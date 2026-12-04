---
name: skylinks-spec
description: Write or update the spec for a Skylinks tool (dashboard, app, extension module, shared artifact) before building or changing it. Interviews the owner in plain words, sets the risk tier, and keeps one spec per tool from vibe-coded prototype to repo. Use before any new build, any behavior change, or when graduating a prototype into a repo.
---

# Skylinks spec

Policy: the Skylinks Build Standard in Notion (https://app.notion.com/p/42cfe8ecae8f815887fcd31ae7367031) and PROTOCOLS.md section 9. If they disagree with this skill, follow the stricter one and say so.

One tool has one spec, one Claude Artifact Registry row and one codebase from first prototype to live tool. Never start a second spec for the same tool. The person you're helping may not be a developer: carry the process for them and use plain words. Don't say "spec", "tier" or "requirement" unless they do; say "what it should do", "what it must never do", "how we'll know it works".

## 1. Find what exists

1. Search the Claude Artifact Registry (data source `collection://4ce5d7da-a26a-47d4-aacc-a00725a8c314`) by Domain and keywords in Name and Purpose. In a repo, also look for `SPEC.md` beside the code.
2. If a Live or Pilot tool already covers most of it, tell the person who owns it and suggest extending that one. Ask before building anything new.
3. If the tool has a row or a `SPEC.md`, you're updating it. Read it first.

## 2. Decide where the spec lives

- **Vibe coding** (prototype in Claude chat, no repo): the spec is the tool's registry page. Create the row from the "Dashboard or app record" template if missing: Status In design, Phase Vibe coding, Owner, Purpose, Intent, Domain, Risk Tier.
- **Agentic coding** (code in skylinks-extension or SLE): the spec is `SPEC.md` beside the code, from `SPEC_TEMPLATE.md`. The registry row's Spec property links to it.

## 3. Interview (five minutes, one question at a time)

Ask only what you can't fill from the request, the code or the registry. Offer your best guess for them to confirm instead of open questions.

1. What goes wrong or takes too long today, and for whom? (Problem)
2. Who opens it, when, and on what device? (Users and moment of use)
3. Walk me through using it, start to finish. What do you see, what do you click? Turn the answers into numbered requirements R1, R2... Each one must be checkable.
4. Where does each number or list come from? Does it change anything anywhere, or only show and draft? (Data)
5. What must it never do? Offer the usual ones: never place or submit an order, never send email or Slack by itself, never show customer contact details, never change prices or pay.
6. How will you know it works? For each requirement: "do this, see this". (Done when)

## 4. Set the risk tier

- **Tier 1** if it writes to a live system (Lightspeed, Chronogolf, shared Notion data, Supabase, Airtable, vendor carts), handles customer, member, payroll or payment data, runs unattended (scheduled, webhook), or staff who didn't build it will rely on it.
- **Tier 2** otherwise (read-only dashboards, calculators, browser-only tools, personal views).
- When unsure, Tier 1. In agentic coding, a Tier 1 spec needs Ian's (or Kiwi's) approval before code changes: record the date and source in the spec header and the registry's Spec Approved and Spec Approved By. Vibe-coding prototypes don't write to live systems at all; needing to write is a graduation trigger.

## 5. Write it, read it back

- Fill sections 1-6 for a prototype; add 7-11 at graduation. Keep it short. Synthetic examples only (jane@example.com, 555-0100).
- Read it back as a short plain list and get a yes. Add a dated change log line.
- Then build. In later sessions, change the spec first when the idea changes, then the code.

## 6. Graduation check

Each time you update a prototype's spec, check the triggers: needs to write to a live system; others rely on it weekly; needs a secret, server, schedule or webhook; handles personal or payment data; should become an extension module or SWS service; too big to change safely in chat. If any is true, tell the person in one sentence that it's ready to move into the repo, and that nothing restarts: the same page and the same plan move over. Then follow PROTOCOLS.md section 9 (skylinks-extension) or the SLE equivalent.

## Stop and ask

- No spec yet: draft one before building.
- The request changes what the spec says: agree the change first.
- Code and spec disagree: say where, and ask which is right.
- Tier 1 work in a repo without recorded approval: ask Ian.
- The tool overlaps someone else's: name the owner and suggest extending theirs.
