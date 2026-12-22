# Contractor of every Work: design (approved 2026-12-22, option A)

**Why:** set who does each Work once, in the Master Plan, and still allow exceptions in a unit.

**Rules**
- One contractor per Work. Picking one moves every unfinished step; finished steps keep theirs as history. A half-ticked step is unfinished.
- The default is stored per project, on the trade: `trades/{id}.contractorIds`. Missing or empty: no default, nothing is marked.
- Apply sets the default of a project when every unit there that has the Work was chosen. Otherwise only the chosen units change and get the mark.
- Units that already have another contractor (not the default) are asked about; "Keep theirs" is preselected.
- Mark: a default exists and an unfinished step has another contractor, or none. Reset puts the default on the unfinished steps.
- Contractors: `{name, scope?, deleted?}`, always linked by id. Delete only hides: finished steps still show the name. Admins only, because it writes in every project.
- Undo is the Master Plan's own: per device, skips what was changed since.
- No change to firestore.rules. New steps get the default when an admin adds them; the rules make others add them empty.

**Approaches:** per-step choice in the Master Plan (exact, but crowded); a separate master collection (needs new rules, and one default cannot differ per project); the default on the trade (chosen).

**Not included:** undo for deleting a contractor.
