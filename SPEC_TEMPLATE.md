# <Tool name>: Spec

<!--
Skylinks spec template. Policy: "Skylinks Build Standard" in Notion
(https://app.notion.com/p/42cfe8ecae8f815887fcd31ae7367031) and PROTOCOLS.md section 9.

One tool, one spec, one registry row. The spec starts in the vibe-coding phase with
sections 1-6 (on the tool's Claude Artifact Registry page) and moves here at graduation,
when sections 7-11 are added. Never start a second spec for the same tool: update this one.

Agents: if the code and this spec disagree, stop and ask which is right. Change the spec
first (with the owner's OK), then the code, in the same pull request.
Keep it short. Plain words. No real customer, member, payroll or card data.
-->

| | |
|---|---|
| Registry | CAR-<n>: <link to the Claude Artifact Registry row> |
| Owner | <first name> |
| Phase | Agentic coding (graduated <YYYY-MM-DD>) |
| Risk tier | Tier 1 (writes to a live system, handles personal or payment data, runs unattended, or used by staff who didn't build it) / Tier 2 (everything else) |
| Spec approved | Tier 1: <YYYY-MM-DD> by Ian, <link to PR, chat or Comms thread>. Tier 2: not needed |
| Code | <repo path, e.g. artifacts/<slug>/index.html or extension/modules/<id>/> |

## Prototype spec

### 1. Problem
What goes wrong or takes too long today, and who feels it. One or two sentences.

### 2. Users and moment of use
Who opens it, when, and on what device. Example: "Pro Shop closer, at close, on the shop iPad."

### 3. What it does
Numbered, testable requirements. Pull requests refer to these numbers.
- R1:
- R2:

### 4. Data
- Reads:
- Writes: (system and what changes; "none" for read-only tools)
- Stores: (artifact storage / browser only / nothing)
- Source of truth for each thing it shows:

### 5. Never
Things it must never do. Example: "Never submits an order." "Never shows customer phone numbers."
- 

### 6. Done when
One check per requirement, written so a non-developer can run it.
- [ ] R1: <what you do> → <what you should see>

## Build spec (added at graduation)

### 7. Design
Where the code lives, how it's structured, and which shared pieces it reuses (`content/core/*`,
house style, Supabase views). Settings and constants in one place.

### 8. Failure handling
Empty data, signed out, network errors, partial writes, retries. What the person sees each time.

### 9. Security and data rules
Secrets (none in code), personal data it touches, what it logs (never records or contact
details), who can open it (Access).

### 10. Rollout and undo
How it reaches users, how to turn it off, how to undo a bad write.

### 11. Open questions
Each with who decides.
- 

## Change log
- <YYYY-MM-DD>: <what changed in the spec and why> (<who>)
