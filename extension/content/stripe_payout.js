(function StripePayoutExcelUI() {

  // ─────────────────────────────────────────────────────────────────────────────
  // Stripe — Save Payouts as Excel
  //
  // Input is Stripe's own "Itemized" download from Reports > Payout reconciliation
  // (Sandy picks the day or date range there). This tool reads that CSV file, checks
  // it, and saves an itemized .xlsx: one row per balance transaction, one summary row
  // per payout, totals as real Excel formulas.
  //
  // It makes NO network calls and never touches Stripe auth (docs/api_refs/stripe.md).
  // Column names are Stripe's (payout_reconciliation.itemized.*); see
  // https://docs.stripe.com/reports/payout-reconciliation#available-columns
  // ─────────────────────────────────────────────────────────────────────────────

  const { makeLogger, createModal, csv, table, theme } = window.SkylinksUtils;
  const log = makeLogger('Stripe Payouts');

  const REQUIRED = ['automatic_payout_id', 'automatic_payout_effective_at', 'reporting_category', 'gross', 'fee', 'net', 'description'];
  const MONEY_FMT = '"$"#,##0.00;[Red]-"$"#,##0.00';

  // Optional Rex tag. Only pattern seen so far is "Reservation:" and it is unconfirmed.
  // To drop it: set ENABLE_REX_TAG to false (or delete rexTag and the Tag column).
  const ENABLE_REX_TAG = true;
  const rexTag = desc => (/^\s*Reservation:/i.test(desc) ? 'Rex' : '');

  // Customer emails must never reach the file.
  const stripEmails = s => String(s || '').replace(/[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+/g, '').replace(/\(\s*\)|<\s*>/g, '').replace(/\s{2,}/g, ' ').trim();

  const cents = v => Math.round(parseFloat(v || '0') * 100);
  const isMoney = v => /^-?\d+(\.\d{1,2})?$/.test(String(v || '').trim());
  const usd = c => (c < 0 ? '-$' : '$') + (Math.abs(c) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  // "2026-11-10 17:15:00" (UTC) -> { date, time } in Pacific, via Intl (never getTimezoneOffset).
  function pacificParts(utcStr) {
    const d = new Date(String(utcStr).trim().replace(' ', 'T').replace(/Z?$/, 'Z'));
    if (isNaN(d)) return null;
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(d).map(x => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  }

  const typeOf = cat => {
    const c = String(cat || '').toLowerCase();
    return c === 'charge' || c === 'payment' ? 'charge' : c === 'refund' ? 'refund' : 'adjustment';
  };

  // Pure: Stripe CSV rows -> normalized items. Everything is integer cents.
  function normalizeCsvRows(rows) {
    const hasUtc = rows.length && 'created_utc' in rows[0];
    const problems = [];
    const items = [];
    const payoutRows = {};     // automatic_payout_id -> cents Stripe says was paid out, if it lists the payout itself
    let unpaid = 0;

    rows.forEach(r => {
      const id = (r.automatic_payout_id || '').trim();
      if (!id) { unpaid++; return; }              // not part of a payout yet
      const gross = cents(r.gross), fee = cents(r.fee), net = cents(r.net);
      if (gross - fee !== net) problems.push(`Row ${r._lineNumber}: gross − fee ≠ net`);
      const cat = (r.reporting_category || '').toLowerCase();
      if (cat === 'payout') { payoutRows[id] = (payoutRows[id] || 0) + Math.abs(net); return; }
      const t = hasUtc ? pacificParts(r.created_utc) : null;
      const raw = String(r.created || '').trim().replace('T', ' ');
      items.push({
        payoutDate: (r.automatic_payout_effective_at || '').trim().slice(0, 10), payoutId: id,
        date: t ? t.date : raw.slice(0, 10), time: t ? t.time : raw.slice(11, 16),
        type: typeOf(cat), category: cat, gross, fee, net, description: stripEmails(r.description),
      });
    });
    return { items, payoutRows, unpaid, timeSource: hasUtc ? 'utc' : 'as-exported', problems };
  }

  // Pure: normalized items -> { items, payouts, totals, unpaid, timeSource, problems }.
  // A non-empty `problems` means: do not produce a file.
  function assemble(items, payoutRows, { unpaid = 0, timeSource = 'as-exported', problems = [] } = {}) {
    items.sort((a, b) => (a.payoutDate + a.payoutId + a.date + a.time).localeCompare(b.payoutDate + b.payoutId + b.date + b.time));
    const byId = new Map();
    items.forEach(i => {
      if (!byId.has(i.payoutId)) byId.set(i.payoutId, { id: i.payoutId, date: i.payoutDate, count: 0, gross: 0, fee: 0, net: 0 });
      const p = byId.get(i.payoutId);
      p.count++; p.gross += i.gross; p.fee += i.fee; p.net += i.net;
    });
    const payouts = [...byId.values()];
    payouts.forEach(p => {
      p.listed = p.id in payoutRows ? payoutRows[p.id] : null;     // the payout's own figure, when the source has one
      if (p.listed !== null && p.listed !== p.net) problems.push(`Payout ${p.id}: items total ${usd(p.net)} but the payout is ${usd(p.listed)}`);
    });
    const sum = k => items.reduce((s, i) => s + i[k], 0);
    return { items, payouts, totals: { gross: sum('gross'), fee: sum('fee'), net: sum('net') }, unpaid, timeSource, problems };
  }

  function summarize(rows) {
    const n = normalizeCsvRows(rows);
    return assemble(n.items, n.payoutRows, n);
  }

  // ── Reading the Stripe payout page (dashboard.stripe.com/.../payouts/po_...) ──
  // Pure helpers first (unit-tested), DOM code after. The page shows a Summary table
  // (Charges / Refunds / Adjustments with Count, Gross, Fees, Total, and a "Payouts" row)
  // and a Transactions table (Type, Gross, Fee, Total, Description, Date as "Nov 9").
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const monthIdx = name => MONTHS.indexOf(String(name || '').slice(0, 3).toLowerCase());

  // "$67.00 USD", "-$2.24 USD", "$-2.24", "-$1,234.50" -> cents (null if no amount)
  function parseMoney(text) {
    const m = String(text || '').match(/(-)?\s*\$\s*(-)?\s*([\d,]+(?:\.\d{1,2})?)/);
    if (!m) return null;
    const c = Math.round(parseFloat(m[3].replace(/,/g, '')) * 100);
    return m[1] || m[2] ? -c : c;
  }

  // "Thursday, November 12" -> "2026-11-12": the year is the one (near today) where that weekday matches.
  function parseArrival(text, todayIso) {
    const m = String(text || '').match(/(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),?\s+([A-Za-z]+)\s+(\d{1,2})/);
    if (!m) return null;
    const mo = monthIdx(m[2]), day = +m[3], wd = WEEKDAYS.indexOf(m[1].toLowerCase());
    if (mo < 0) return null;
    const ty = +String(todayIso).slice(0, 4), today = Date.parse(todayIso);
    const cands = [ty - 1, ty, ty + 1]
      .map(y => Date.UTC(y, mo, day)).filter(ms => new Date(ms).getUTCDay() === wd)
      .sort((a, b) => Math.abs(a - today) - Math.abs(b - today));
    return cands.length ? new Date(cands[0]).toISOString().slice(0, 10) : null;
  }

  // "Nov 9" -> "2026-11-09", given the payout's arrival date (items are never after it).
  function itemDate(text, arrivalIso) {
    const m = String(text || '').trim().match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,\s*(\d{4}))?$/);
    if (!m) return null;
    const mo = monthIdx(m[1]);
    if (mo < 0) return null;
    const ay = +arrivalIso.slice(0, 4), am = +arrivalIso.slice(5, 7) - 1;
    const y = m[3] ? +m[3] : (mo > am ? ay - 1 : ay);
    return `${y}-${String(mo + 1).padStart(2, '0')}-${String(+m[2]).padStart(2, '0')}`;
  }

  // Cells -> items. `tx` rows are objects keyed by lower-cased header: type, gross, fee, total, description, date.
  function pageItems(txRows, payoutId, arrival) {
    const problems = [];
    const items = txRows.map((r, i) => {
      const gross = parseMoney(r.gross), fee = parseMoney(r.fee), net = parseMoney(r.total), date = itemDate(r.date, arrival);
      if (gross === null || fee === null || net === null) problems.push(`Item ${i + 1}: amount not readable`);
      if (!date) problems.push(`Item ${i + 1}: date not readable`);
      if (gross !== null && fee !== null && net !== null && gross + fee !== net) problems.push(`Item ${i + 1}: gross + fee ≠ total`);
      const cat = String(r.type || '').trim().toLowerCase();
      return {
        payoutDate: arrival, payoutId, date: date || '', time: '', type: typeOf(cat), category: cat,
        gross: gross || 0, fee: -(fee || 0) || 0, net: net || 0,                    // page shows fees as negatives; the model keeps fee positive
        description: stripEmails(r.description),
      };
    });
    return { items, problems };
  }

  // Page summary rows ([label, count, gross, fees, total] ... ['', 'Payouts', amount]) vs the items we read.
  function checkPageSummary(items, summaryRows) {
    const problems = [];
    const cats = { charges: 'charge', refunds: 'refund', adjustments: 'adjustment' };
    let payout = null, expectedCount = 0;
    summaryRows.forEach(cells => {
      const label = String(cells[0] || '').trim().toLowerCase();
      if (cells.some(c => String(c).trim().toLowerCase() === 'payouts')) { payout = parseMoney(cells[cells.length - 1]); return; }
      if (!(label in cats)) return;
      const type = cats[label], mine = items.filter(i => i.type === type);
      const count = parseInt(cells[1], 10), gross = parseMoney(cells[2]), fees = parseMoney(cells[3]), total = parseMoney(cells[4]);
      expectedCount += isNaN(count) ? 0 : count;
      const sum = k => mine.reduce((s, i) => s + i[k], 0);
      if (mine.length !== count) problems.push(`${label}: read ${mine.length} but the page says ${count}`);
      if (gross !== null && sum('gross') !== gross) problems.push(`${label}: gross ${usd(sum('gross'))} vs page ${usd(gross)}`);
      if (fees !== null && -sum('fee') !== fees) problems.push(`${label}: fees differ from the page`);
      if (total !== null && sum('net') !== total) problems.push(`${label}: total ${usd(sum('net'))} vs page ${usd(total)}`);
    });
    if (payout === null) problems.push('Couldn’t find the payout amount on the page');
    return { problems, payout, expectedCount };
  }

  const money = c => ({ t: 'n', v: c / 100, z: MONEY_FMT });

  // Pure: summary -> { items: aoa, payouts: aoa }. Totals are real Excel formulas.
  function buildSheets(sum) {
    const head = ['Payout Date', 'Payout ID', 'Item Date', 'Time (PT)', 'Type', 'Category', 'Gross', 'Fee', 'Net', 'Description'];
    if (ENABLE_REX_TAG) head.push('Tag');
    const a = [head];
    sum.items.forEach(i => {
      const row = [i.payoutDate, i.payoutId, i.date, i.time, i.type, i.category, money(i.gross), money(i.fee), money(i.net), i.description];
      if (ENABLE_REX_TAG) row.push(rexTag(i.description));
      a.push(row);
    });
    const last = a.length;                                   // last data row (1-based; header is row 1)
    const f = (col, v) => ({ t: 'n', f: `SUM(${col}2:${col}${last})`, v: v / 100, z: MONEY_FMT });
    a.push(['Totals', '', '', '', '', '', f('G', sum.totals.gross), f('H', sum.totals.fee), f('I', sum.totals.net), '']);

    const ph = ['Payout Date', 'Payout ID', 'Items', 'Gross', 'Fees', 'Net', 'Gross − fees'];
    const p = [ph];
    const rng = c => `Items!$${c}$2:$${c}$${last}`;
    sum.payouts.forEach((x, i) => {
      const r = i + 2;
      p.push([x.date, x.id,
        { t: 'n', f: `COUNTIF(${rng('B')},B${r})`, v: x.count },
        { t: 'n', f: `SUMIF(${rng('B')},B${r},${rng('G')})`, v: x.gross / 100, z: MONEY_FMT },
        { t: 'n', f: `SUMIF(${rng('B')},B${r},${rng('H')})`, v: x.fee / 100, z: MONEY_FMT },
        { t: 'n', f: `SUMIF(${rng('B')},B${r},${rng('I')})`, v: x.net / 100, z: MONEY_FMT },
        { t: 'n', f: `D${r}-E${r}`, v: (x.gross - x.fee) / 100, z: MONEY_FMT }]);
    });
    const pl = p.length;
    const s = (col, v, fmt) => ({ t: 'n', f: `SUM(${col}2:${col}${pl})`, v, z: fmt });
    p.push(['Totals', '', s('C', sum.items.length), s('D', sum.totals.gross / 100, MONEY_FMT), s('E', sum.totals.fee / 100, MONEY_FMT),
      s('F', sum.totals.net / 100, MONEY_FMT), s('G', (sum.totals.gross - sum.totals.fee) / 100, MONEY_FMT)]);
    return { items: a, payouts: p };
  }

  function fileName(sum) {
    const ds = sum.payouts.map(p => p.date).sort();
    if (sum.payouts.length === 1) return `stripe-payout-${ds[0]}-${sum.payouts[0].id}.xlsx`;
    return ds[0] === ds[ds.length - 1] ? `stripe-payouts-${ds[0]}.xlsx` : `stripe-payouts-${ds[0]}_to_${ds[ds.length - 1]}.xlsx`;
  }

  function toXlsxBlob(sum) {
    const sheets = buildSheets(sum);
    const wsI = XLSX.utils.aoa_to_sheet(sheets.items);
    wsI['!cols'] = [12, 28, 11, 10, 11, 18, 12, 12, 12, 50, 8].map(w => ({ wch: w }));
    const wsP = XLSX.utils.aoa_to_sheet(sheets.payouts);
    wsP['!cols'] = [12, 28, 8, 12, 12, 12, 14].map(w => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsP, 'Payouts');
    XLSX.utils.book_append_sheet(wb, wsI, 'Items');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // Test hook for the Node unit script (no effect in the browser).
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { summarize, assemble, buildSheets, stripEmails, rexTag, pacificParts, fileName, REQUIRED, parseMoney, parseArrival, itemDate, pageItems, checkPageSummary };
    return;
  }

  function downloadButton(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.textContent = `⬇  Download ${filename}`;
    a.style.cssText = `display:inline-block;padding:10px 16px;background:#eeb02b;color:#000;font-weight:700;text-decoration:none;border-radius:${theme.radius.input};`;
    return a;
  }

  const onPayoutPage = /\/payouts\/po_[A-Za-z0-9]+/.test(location.pathname);
  const muted = `font-size:0.875rem;color:${theme.color.muted};line-height:1.6;`;

  const body = document.createElement('div');
  body.innerHTML = `
    ${onPayoutPage ? `<p id="stripe-payout-page-note" style="margin:0 0 12px;${muted}">Reading this payout from the page…</p>` : `
    <p style="margin:0 0 12px;${muted}">Open a payout (Payouts › pick one) and click this tool again to save it as Excel.</p>`}
    <details ${onPayoutPage ? '' : 'open'} style="margin-top:6px;">
      <summary style="cursor:pointer;${muted}">Several payouts at once? Use Stripe’s itemized report</summary>
      <ol style="margin:8px 0 10px 18px;padding:0;${muted}">
        <li>In Stripe, open <b>Reports › Payout reconciliation</b> and pick the date range (use the payouts’ arrival dates).</li>
        <li>Click <b>Download › Itemized</b> (CSV). Choose <b>Pacific</b> time if it asks.</li>
        <li>Pick that downloaded file here.</li>
      </ol>
      <input id="stripe-payout-file" type="file" accept=".csv,text/csv" style="font-size:0.875rem;">
    </details>`;

  const modal = createModal({
    id: 'stripe-payout',
    title: 'Save Payouts as Excel',
    emoji: '💳',
    description: 'Saves a Stripe payout, itemized, as an Excel file with totals.',
    body,
    runLabel: null,
  });

  const input = document.getElementById('stripe-payout-file');

  // Shared by both sources: show the result and the download button for a validated summary.
  function present(sum, how) {
    const t = sum.totals;
    const extra = [];
    if (sum.unpaid) extra.push(`${sum.unpaid} item(s) not in a payout yet were left out`);
    if (sum.timeSource === 'as-exported') extra.push('times are as Stripe exported them — pick Pacific in the download dialog');
    if (sum.timeSource === 'date-only') extra.push('Stripe’s page shows dates only, so there are no times');
    const checked = how === 'page' ? ' The totals match the page’s own payout amount.' : ' Compare each payout’s Net to its bank deposit.';
    modal.setStatus(
      `✅ ${sum.payouts.length} payout(s), ${sum.items.length} item(s): gross ${usd(t.gross)} − fees ${usd(t.fee)} = ${usd(t.gross - t.fee)}.${checked}` +
      (extra.length ? ` (${extra.join('; ')}.)` : ''), 'success');
    log(`Built ${sum.payouts.length} payout(s), ${sum.items.length} item(s), source=${how}, timeSource=${sum.timeSource}`);

    const result = document.createElement('div');
    result.appendChild(downloadButton(toXlsxBlob(sum), fileName(sum)));
    const PREVIEW = [
      { header: 'Payout date', value: p => p.date },
      { header: 'Payout', value: p => p.id },
      { header: 'Items', value: p => p.count, align: 'right' },
      { header: 'Gross', value: p => usd(p.gross), align: 'right' },
      { header: 'Fees', value: p => usd(p.fee), align: 'right' },
      { header: 'Net', value: p => usd(p.net), align: 'right' },
    ];
    const tbl = table.render(sum.payouts, PREVIEW);
    tbl.style.marginTop = '12px';
    result.appendChild(tbl);
    modal.showResult(result);
  }

  function refuse(sum, where) {
    // Never silently produce a wrong file.
    modal.setStatus(`⚠️ The numbers ${where} don’t add up, so no Excel file was made: ${sum.problems.slice(0, 3).join('; ')}${sum.problems.length > 3 ? '…' : ''}. ` +
      (where === 'on the page' ? 'The payout may have more pages than were read. Scroll the Transactions list to the bottom and try again, and tell Ian if it still happens.' : 'Download it again from Stripe, and tell Ian if it still happens.'), 'warn');
    log(`Totals problems: ${sum.problems.length}`);
  }

  // ── Source 1: this page (a Stripe payout detail page) ──
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const headsOf = t => [...t.querySelectorAll('th')].map(h => h.innerText.trim().toLowerCase().replace(/[^a-z ]/g, '').trim());
  const findTable = pred => [...document.querySelectorAll('table')].find(t => pred(headsOf(t)));
  const txTable = () => findTable(h => h.includes('description') && h.includes('date') && h.includes('gross'));
  const summaryTable = () => findTable(h => h.includes('count') && h.includes('gross'));

  function readTx(t) {
    const heads = headsOf(t);
    return [...t.querySelectorAll('tbody tr')].map(tr => {
      const cells = [...tr.querySelectorAll('td')].map(c => c.innerText.trim());
      return Object.fromEntries(heads.map((h, i) => [h, cells[i] || '']));
    }).filter(r => r.type || r.gross);
  }
  const sig = rows => rows.map(r => `${r.type}|${r.gross}|${r.date}|${r.description}`).join('\n');

  function nextButton(t) {
    const scope = t.closest('section') || t.parentElement.parentElement || document;
    return [...scope.querySelectorAll('button,[role=button]')].find(b =>
      /next page/i.test(b.getAttribute('aria-label') || b.innerText || '') && !b.disabled && b.getAttribute('aria-disabled') !== 'true');
  }

  async function readPayoutPage() {
    const note = document.getElementById('stripe-payout-page-note');
    let tbl = null;
    for (let i = 0; i < 25 && !(tbl = txTable() && summaryTable() ? txTable() : null); i++) await sleep(400);
    if (!tbl) {
      modal.setStatus('❌ This page doesn’t look like a Stripe payout page (no Transactions list found). Open a payout and try again.', 'error');
      log('Payout tables not found');
      return;
    }
    const payoutId = (location.pathname.match(/\/payouts\/(po_[A-Za-z0-9]+)/) || [])[1];
    const arrival = parseArrival(document.body.innerText, window.SkylinksUtils.dates.todayPacific());
    if (!arrival) {
      modal.setStatus('❌ Couldn’t find the payout’s arrival date on this page.', 'error');
      log('Arrival date not found');
      return;
    }

    const all = [];
    const problems = [];
    for (let page = 1; page <= 100; page++) {
      const rows = readTx(tbl);
      all.push(...rows);
      const next = nextButton(tbl);
      if (!next) break;
      const before = sig(rows);
      next.click();
      let moved = false;
      for (let i = 0; i < 15 && !moved; i++) { await sleep(300); tbl = txTable() || tbl; moved = sig(readTx(tbl)) !== before; }
      if (!moved) { problems.push('The Transactions list didn’t move to the next page'); break; }
    }

    const sumRows = [...summaryTable().querySelectorAll('tbody tr, tfoot tr')].map(tr => [...tr.querySelectorAll('td,th')].map(c => c.innerText.trim()));
    const read = pageItems(all, payoutId, arrival);
    const check = checkPageSummary(read.items, sumRows);
    const sum = assemble(read.items, { [payoutId]: check.payout }, { timeSource: 'date-only', problems: problems.concat(read.problems, check.problems) });
    if (note) note.textContent = `Read ${all.length} item(s) from this payout.`;
    if (!sum.items.length && !sum.problems.length) { modal.setStatus('No items on this payout — nothing to save.', 'warn'); return; }
    if (sum.problems.length) { refuse(sum, 'on the page'); return; }
    present(sum, 'page');
  }

  // ── Source 2: Stripe's itemized CSV (one or many payouts) ──
  function handle(text) {
    modal.resetResult();
    const clean = String(text || '').replace(/^﻿/, '');
    const headerLine = clean.split(/\r?\n/, 1)[0] || '';
    const have = headerLine.split(',').map(h => h.trim().toLowerCase().replace(/^"|"$/g, ''));
    const missing = REQUIRED.filter(c => !have.includes(c)).concat(have.includes('created_utc') || have.includes('created') ? [] : ['created']);
    if (missing.length) {
      modal.setStatus(`❌ That doesn’t look like Stripe’s itemized payout report (missing: ${missing.join(', ')}). Download Itemized from Reports › Payout reconciliation.`, 'error');
      log(`Missing columns: ${missing.join(',')}`);
      return;
    }
    const rows = csv.parseCSV(clean);
    const badMoney = rows.find(r => (r.automatic_payout_id || '').trim() && ![r.gross, r.fee, r.net].every(isMoney));
    if (badMoney) {
      modal.setStatus('❌ Some amounts in that file aren’t plain numbers. Download the report again from Stripe.', 'error');
      log(`Non-numeric amount near line ${badMoney._lineNumber}`);
      return;
    }
    const sum = summarize(rows);
    if (!sum.payouts.length) {
      modal.setStatus(`No payouts in that file${sum.unpaid ? ` (${sum.unpaid} item(s) aren’t in a payout yet)` : ''} — nothing to save.`, 'warn');
      return;
    }
    if (sum.problems.length) { refuse(sum, 'in that file'); return; }
    present(sum, 'csv');
  }

  if (typeof XLSX === 'undefined') {
    modal.setStatus('❌ The Excel library didn’t load. Reload the extension and try again.', 'error');
    log.error('XLSX global missing');
    return;
  }

  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handle(String(reader.result || ''));
    reader.onerror = () => { modal.setStatus('❌ Couldn’t read that file.', 'error'); log.error('FileReader failed'); };
    reader.readAsText(file);
  });

  if (onPayoutPage) {
    readPayoutPage().catch(err => {
      modal.setStatus('❌ Something went wrong reading this payout. Copy the diagnostics from the extension popup and send them to Ian.', 'error');
      log.error('readPayoutPage failed', err);
    });
  }

})();
