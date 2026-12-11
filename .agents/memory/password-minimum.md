---
name: Password minimum
description: Sufra's requested minimum length for passwords created during signup or in Account Security.
---

Require at least 15 characters for passwords created in Account Security to match the current Clerk signup policy. The managed Clerk policy is enforced server-side, so local form validation should not promise a shorter password will work.

**Why:** The user noticed that signup required 15 characters while Account Security required 8, then asked to raise Account Security to 15 to match signup.

**How to apply:** Keep the Account Security help text, input validation, and submit button threshold aligned at 15 unless the Clerk signup policy changes.
