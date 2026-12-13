---
name: Ramadan demo release gate
description: User-approved scope boundary for Sufra's Ramadan demo and real-user booking/chat.
---

For the Sufra Ramadan demo, implement the published totals and release verification work while deferring ratings, reports, and account enforcement.

**Why:** The user approved issue #19 and explicitly deferred issue #18.

**How to apply:** Keep ratings, reports, and enforcement checks open until that feature is implemented. In production, keep public data read-only and block user-created offers, booking actions, and private chat messages or locations; the development preview stays interactive for synthetic tests. Re-enable production writes only after the report path and reviewer are ready. Do not claim published release checks passed before verifying them on the published app.
