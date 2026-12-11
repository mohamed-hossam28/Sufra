---
name: Signup destination
description: User-selected landing page after Sufra sign-up and profile completion.
---

For new Sufra sign-ups and profile completion, always use the account overview at `/account`, not account security, even if the sign-up URL carries another return target.

**Why:** The user explicitly said the overview is a better post-signup landing page.

**How to apply:** Force `/account` as the post-signup destination. Preserve explicit local return targets for sign-in flows that began from a protected page.
