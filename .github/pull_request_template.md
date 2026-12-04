## What and why

## Spec
<!-- Link the SPEC.md, list the requirements this PR touches (R1, R2...), and say how each Done-when check was tested. Tier 1: link Ian's spec approval. Write "No behavior change" if none. -->

## Checklist
- [ ] New `<initials>/<topic>` branch from current `main`, or a completed `dev-<initials>` branch; this PR targets `main`
- [ ] `node scripts/check-repo.js` passes
- [ ] `SPEC.md` matches the change (updated in this PR if behavior changed; Tier 1 spec approved by Ian)
- [ ] No secrets, card data, payroll, or customer/member PII; no new third-party contacts (examples are synthetic)
- [ ] Loaded unpacked from `extension/` and tested the changed tool (say what you tested)
- [ ] If it writes to a live system: approval path followed, shows records and an undo plan
- [ ] Nothing is sent or placed automatically (drafts only); a person submits orders
- [ ] Logs say what happened (row numbers, counts), not names or contact details
- [ ] `manifest.json` version bumped and `extension/CHANGELOG.md` updated (if user-visible)
- [ ] `AGENTS.md` / docs updated (if structure or conventions changed)
- [ ] Any new host or permission is in `manifest.json` and listed under `pending` in `scripts/approved-permissions.json` (Ian approves at merge)
