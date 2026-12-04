# Pro Shop Ordering & Receiving: Spec

<!--
DRAFT for LC to confirm. Written 2026-12-04 by Claude for Ian as the first retrofit spec under
the Skylinks Build Standard (PROTOCOLS.md section 9). Built from the Claude Artifact Registry
record (CAR-111), the Task List history and this folder. Nothing here changes the tool.
LC: correct anything wrong in the PR, then remove the DRAFT line.
-->

**Status: DRAFT, needs LC's confirmation.**

| | |
|---|---|
| Registry | CAR-111: [Pro Shop Ordering & Receiving](https://app.notion.com/p/42cfe8ecae8f819e927ec2f547b20463) (formerly Pro Shop Order Run) |
| Owner | LC (Daniel builds and tests under his own ordering grant) |
| Phase | Agentic coding (retrofit; the tool was built before the Build Standard) |
| Risk tier | Tier 1: Claude runs started from the page write purchase orders, costs and case breakdowns to Lightspeed Retail, and fill vendor carts |
| Spec approved | Not yet. Needs Ian's approval once LC confirms the draft |
| Code | `artifacts/order-run/index.html`, published to [the artifact](https://claude.ai/artifact/A46JNVDxUR84mEGpHv8Ujq). See open question Q1: the published page has moved ahead of this file |

## Prototype spec

### 1. Problem
Weekly Pro Shop ordering and PO entry were done last minute and by hand: guessing quantities, hand-keying orders to each vendor, then hand-keying invoices into Lightspeed. LC and Daniel need one checked flow they can run every week.

### 2. Users and moment of use
- LC and Daniel, weekly (Tuesday), on a computer with Claude in Chrome, to build and place the order.
- LC and Daniel, on each delivery, to turn the invoice into a checked Lightspeed PO.

### 3. What it does
- R1: Shows last week's sales by category (alcohol, non-alcoholic, snacks, merch) and the top sellers, from Lightspeed Retail.
- R2: Suggests ideas: items selling faster, items to check on the shelf (usually sell but barely sold), and items to consider cutting.
- R3: Builds this week's order by vendor. Pace = average weekly units over 4 weeks; par = pace × weeks until the next delivery plus a cushion (currently 1.3×); cases = what's needed to get back to par, rounded up to whole cases, capped at about 4 weeks of sales, with 1 case always allowed.
- R4: When Lightspeed shows negative stock, orders back what sold last week instead of filling to par.
- R5: Groups vendors by how they're ordered (order online, email the rep, store run, needs a vendor in Lightspeed) and gives each one a button: copy the order and open the portal, or open a prefilled Gmail draft.
- R6: Lets the person change any case quantity (0 removes it) and mark each vendor Done. These choices save in the artifact.
- R7: Copies an order so Claude can fill that vendor's cart. Claude stops at the cart.
- R8: Reads a delivery invoice, matches each line to a Lightspeed item, and flags size, pack or total problems before anything is entered.
- R9: Buttons start Claude runs that enter, check in and break down POs in Lightspeed.
- R10: Shows a weekly PO Score.

### 4. Data
- Reads: Lightspeed Retail (sales, stock, case sizes, vendor per item, costs); Google Drive (invoice scans); the vendor table (ordering method, rep first name, business email, portal link, delivery cadence).
- Writes: through Claude runs only, never from the page itself: Lightspeed Retail POs, item costs and case breakdowns; vendor carts (up to the cart).
- Stores: artifact storage (queue, pars, vendor groups, quantity edits, Done checks).
- Snapshot copy: vendor/item matches and pars are also in Supabase (see 4a). The page does not read or write it yet.
- Source of truth: Lightspeed for sales, stock, items and POs; the vendor table for ordering methods; the invoice for what arrived.

#### 4a. Supabase table `public.vendor_items` (snapshot)
- **Purpose:** one row per Lightspeed item per vendor per location, holding the vendor's SKU, product name, case size, match status and par. It is the start of the Items view, which will let staff see and edit vendor matches outside the page.
- **Where:** Supabase project "Skylinks Data". Row level security is on with no policies and no anon or signed-in grants, so only server-side tools can read it.
- **Key:** `location` (Buchanan or Brentwood), `item_id` (Lightspeed item ID) and `vendor` (vendor code, e.g. `GOLD`, `MARK`, `BRKT`).
- **Columns:** `vendor_sku`, `vendor_product`, `vendor_case_size` (singles per case, always above 0), `match_status` (`confirmed`, `needs_review` or `not_carried`), `par_cases`, `par_basis` (default `before_1.3x`: par before the 1.3× cushion), `notes`, `confirmed_by`, `confirmed_at`, `updated_at`.
- **Case size:** stored as singles. Where a vendor lists packs per case (Markstein), it is packs × pack size.
- **Loaded so far (2026-12-04, Buchanan):** GoldenBrands 81, Markstein 50, Breakthru 29. Items whose name matched only archived Lightspeed items were skipped.
- **Snapshot, not master:** the page's own storage (collection `map`) stays the master until the Items view works. Until then, a change made on the page does not reach the table.
- **Cutover:** when the Items view is ready, reload the table from the page's storage once (per vendor: clear its rows, then load again), check the counts, then switch the page to read and write the table. After that the table is the master and the page storage is retired. Deleting rows in the reload needs Ian's typed "approve".

### 5. Never
- Never checks out, submits or pays for an order, or changes payment, account or delivery details. A person (LC, Daniel or Ian) submits every order.
- Never sends email by itself. It opens a Gmail draft the person reviews and sends.
- Never stores or asks for vendor portal logins or passwords. Staff sign in themselves.
- Never adds customer, member, payroll or card data. Vendor rep business contacts are allowed (Ian, 2026-11-04).
- Never enters a PO line that failed the invoice checks without the person confirming it.

### 6. Done when
- [ ] R1: open the Sales tab → four category totals and top-5 lists for the right sales week.
- [ ] R3/R4: pick an item with positive stock and one with negative stock → cases match the rules above.
- [ ] R5: press a portal vendor's button → order text is copied and the portal opens; press an email vendor's button → a Gmail draft opens, unsent.
- [ ] R6: change a quantity and tick Done, reload → both are kept.
- [ ] R7: run a cart fill for one test item → item in the cart, nothing checked out.
- [ ] R8: load an invoice with a wrong pack size → the line is flagged before entry.
- [ ] R9: run PO entry on one invoice → PO in Lightspeed matches the invoice; logged on the Task List row with undo.
- [ ] R10: the PO Score shows for the current week.

## Build spec

### 7. Design
Single page artifact, published from `artifacts/order-run/index.html` (body only, see `artifacts/README.md`). Data for the week is in one `DATA` block, vendors in `V`, display names in `METHOD`, `GROUPS` and `CAT`, and the week settings in `WEEK_OF` and `KEY`. Cart filling and PO entry run through the skylinks-fill-carts and skylinks-po-queue skills (SLE repo), LC's "Enter Pro Shop POs in Lightspeed" scheduled task, and the Skylinks Tools extension.

### 8. Failure handling
To confirm with LC: what the page shows when the week's data is missing, when a vendor has no email or portal link (it currently says "No email on file yet"), when copying is blocked (it falls back to a text box), and when a Claude run fails partway through a PO.

### 9. Security and data rules
No secrets or logins in the page. Vendor rep business contacts only. The artifact is shared with specific people (Access: Specific people). Live edits are logged on the [Task List row](https://app.notion.com/p/423fe8ecae8f81eeaaf2c93a06fcf389), never in the page.

### 10. Rollout and undo
Changes go through a PR to `main`, then LC republishes to the same artifact link. Undo a bad page change by republishing the previous file. Undo a bad PO by editing or archiving it in Lightspeed, recorded on the Task List row. Clear a bad cart by removing the items before anyone submits.

### 11. Open questions
- Q1 (LC, Ian): the repo file (287 lines, read-only order run) is older than the published tool, which now includes receiving, cart filling and the PO Score. Bring the published HTML back into this folder so the repo is the source again.
- Q2 (LC): confirm the par cushion (1.3×) and the 4-week cap.
- Q3 (LC): confirm the vendor delivery cadences still marked "(guess)".
- Q4 (Ian): approve this spec as Tier 1 once LC confirms it.
- Q5 (LC, Ian): does Skylinks Weekly Ordering (CAR-112) duplicate this tool? If so, retire it.
- Q6 (LC, Ian): what counts as "the Items view works" for the `vendor_items` cutover (4a)?

## Change log
- 2026-12-04: Draft written from the registry record and repo for LC to confirm (Claude, directed by Ian).
- 2026-12-04: Added the Supabase `vendor_items` snapshot (4a) and cutover question Q6; removed Brandon from the order submitters (he has left). Claude, directed by Ian.
