---
name: Verified email identity keys
description: Design constraints for private, stable account-to-email association.
---

Store the association to a verified email as an HMAC of its normalized address; do not persist the raw email in Sufra's account table. Keep the HMAC key stable across deployments. Rotating SESSION_SECRET changes every derived email key and breaks comparisons for existing accounts. If rotation is unavoidable, plan an explicit re-key migration using verified identities from Clerk while preserving account IDs, public codes, and uniqueness.

**Why:** Sufra needs to detect a second Clerk identity claiming an existing verified email without exposing raw email addresses in its own account database.

**How to apply:** Keep normalization and HMAC behavior consistent across releases. Treat SESSION_SECRET rotation as an account-data migration, not routine secret rotation.
