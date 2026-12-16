# Steps as their own right, and IR approval ticks the step

Asked by the owner on 2026-12-16. Items marked **[call]** are the builder's choices.

- **Steps:** added, renamed and removed in one unit at a time, in Edit works and, new, inside an opened step **[call]**.
- **Access:** "works and steps" becomes two rules, `works` and `steps`. A role saved before this keeps steps if it has `works`, until an admin changes it **[call]**. firestore.rules enforces both.
- **IR:** with both ticks on, the step is done and counts in the progress. Taking the approval back reopens it **[call]**. This replaces "they do not change the done tick" in the IR design.
- **Found while checking ticks and calculations:** renaming a ticked step was refused for everyone but admins; removing the only step kept its hidden IR; the unit's banners counted steps but said works.

Approaches: one unit, all units, or a choice each time (the owner picked one unit). For IR, storing `done` on approval was chosen over deriving it, because the calendar, By contractor and the progress all read `done`.

Release: publish firestore.rules first, then the site.
