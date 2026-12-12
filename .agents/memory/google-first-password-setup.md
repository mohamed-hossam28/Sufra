---
name: Google-first password setup
description: Sufra's expected flow when a Google-first identity later adds email and password sign-in.
---

Google-first sign-in should enter the account overview. If the same identity later starts email sign-in without a password, send an email verification link, then require the user to set a password in `/account/security` before allowing access to other app routes. Later email-and-password sign-ins should go directly to `/account`.

**Why:** The user explicitly requested this flow so a Google-created identity can add password sign-in without creating a second Sufra account.

**How to apply:** Preserve the forced security step for passwordless email-link sign-ins and clear it only after a password is saved. Keep the separate sign-up destination rule: new sign-ups still land on `/account`.
