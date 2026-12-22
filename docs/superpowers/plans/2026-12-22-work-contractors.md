# Contractor of every Work: plan

**Spec:** ../specs/2026-12-22-work-contractors-design.md. Keep the look, iPhone targets of 44px, inputs of 16px, no new dependency.

1. **Scope and backup.** `actions.addContractor(name, scope)`, `setScope`, `logic/backup.js` fields. Test: backup with scope and default restores.
2. **Manage list.** `popups/Contractors.jsx`, menu item, `actions.removeContractor(contractor, nextId)`, `usesOf` in `logic/contractors.js`. Test: delete lists the Works and needs a choice.
3. **Edit icon in a unit.** `ui/ContractorPick.jsx`, `popups/WorkContractor.jsx`, `actions.setWorkContractors(p, row, ids)`. Test: finished steps are not written.
4. **Master default.** `pick` on a work of the draft, `planMaster` adds `contractorIds`, `moves`, `defaults`; `applyMaster` and the undo carry them. Test: own contractor kept unless chosen; undo restores works and default.
5. **Mark and reset.** `differs(steps, trade)` in the unit. Test: marked, reset writes the default.
6. **Check** in the emulator with a phone-sized Chrome window, and all rule tests.

**Review focus:** half-ticked steps; a contractor deleted while a draft waits; a Work new in the same draft; a project without the Work; undo after someone ticked.
