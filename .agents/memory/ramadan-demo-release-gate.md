---
name: Ramadan demo scope
description: User-directed ownership and production-write rules for Sufra Ramadan demo issues.
---

Do not add a read-only or booking-blocking production lock in Sufra. The user owns issues #19 and #18; another developer owns issue #20, so do not edit or continue issue #20.

**Why:** The user explicitly stated the repository is private, asked to remove the booking-blocking gate from #19, requested pushing #19 on its own branch and then completing #18, and stated that someone else is responsible for #20.

**How to apply:** Keep booking, offer creation, and chat endpoints enabled in all environments. Deliver #19 and #18 on separate branches and leave #20 untouched.
