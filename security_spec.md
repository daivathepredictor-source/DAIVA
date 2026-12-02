# Security Specification — DAIVA ROHINI & Swayamvar

## 1. Data Invariants
1. **One Profile Per Google Account**: `/seekers/{seekerId}` creation strictly requires `seekerId == request.auth.uid` and `ownerUid == request.auth.uid`, making it impossible for a single Google account to hold multiple profiles.
2. **Verified Google Identity Gate**: Every database read/write requires verified Google Sign-In (`request.auth != null && request.auth.token.email_verified == true`).
3. **Strict PII & National ID Isolation**: Phone numbers, email addresses, and National ID verification hashes live exclusively in `/users/{userId}` (`allow list: if false`, `allow get/write` owner-only). Raw National ID images are never stored in Firestore.
4. **Anti-Spoofed ID Verification Badge**: Setting `isIdVerified: true` on `/seekers/{uid}` requires `/users/{uid}` to already hold `idVerificationStatus == 'verified'` via `get()`.
5. **Unforgeable Connection Requests**: Creating `/connections/{connectionId}` strictly requires `connectionId == request.auth.uid + '__' + toSeekerId`, `fromUid == request.auth.uid`, `fromSeekerId == request.auth.uid`, non-self targeting, and `status == 'pending'`.
6. **Verified-Only Swayamvar Hosting & Joining**: Creating `/swayamvars/{swayamvarId}` and requesting to join `/swayamvars/{swayamvarId}/participants/{uid}` strictly requires National ID verification (`users/{uid}.idVerificationStatus == 'verified'` and `seekers/{uid}.isIdVerified == true`) and non-married/non-locked status.
7. **Single Varmala Immutability**: On `/swayamvars/{swayamvarId}`, only `hostUid` can transition `status` from `'active'` to `'varmala_sent'` targeting an `approved` participant, and `varmalaTargetUid` becomes immutable once set (one single Varmala per Swayamvar). Only `varmalaTargetUid` can accept (`'varmala_accepted'`).
8. **Common Chat Room Gatekeeping**: Only the Swayamvar host or an `approved` participant in `/participants/{uid}` can post messages to `/swayamvars/{swayamvarId}/messages/{messageId}` (while event is active/varmala_sent and not expired).
9. **48-Hour Cancellation Window & Permanent Marriage Lock**: Accepting Varmala atomically seals `/swayamvarMarriages/{sealId}` (`status: 'cooling_off'`, `cancellableUntil <= request.time + 49h`) and updates both partners' `/seekers/{uid}` profiles to `maritalStatus: 'Married'`. Either partner may cancel ONLY before `cancellableUntil`. Once both confirm keeping the marriage (or `request.time >= cancellableUntil`), `/swayamvarMarriages/{sealId}` transitions to terminal `'locked'` and sets `marriageLocked: true` on both `/seekers/{uid}` profiles—permanently blocking marital status changes or profile deletion.
10. **Authentic Seeker Presence Heartbeat**: Only `request.auth.uid == seekerId` may update `isOnline` and `lastSeenAt` on `/seekers/{seekerId}`, and `lastSeenAt` must strictly equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield `PERMISSION_DENIED`)
1. **Unauthenticated Seeker or Swayamvar List**: Reading `/seekers` or `/swayamvars` without `request.auth`.
2. **Duplicate Profile Creation Under Same Google Account**: Creating `/seekers/second_profile_1` (`seekerId != request.auth.uid`).
3. **Forged National ID Badge**: Creating/updating `/seekers/attacker_uid` with `isIdVerified: true` without verified `/users/attacker_uid`.
4. **Unverified Swayamvar Host**: Creating `/swayamvars/sw_1` when `/users/attacker_uid.idVerificationStatus != 'verified'`.
5. **Unverified Swayamvar Join Request**: Creating `/swayamvars/sw_1/participants/attacker_uid` when `/users/attacker_uid.idVerificationStatus != 'verified'`.
6. **Self-Approved Swayamvar Join**: Creating `/swayamvars/sw_1/participants/attacker_uid` with `status: 'approved'` instead of `'pending'`.
7. **Unapproved Chat Injection**: Creating `/swayamvars/sw_1/messages/msg_1` when `/participants/attacker_uid` is `pending` or missing.
8. **Second Varmala / Target Swap**: Host updating `/swayamvars/sw_1` to change `varmalaTargetUid` after `status == 'varmala_sent'`.
9. **Non-Target Varmala Acceptance**: Third-party `attacker_uid` updating `/swayamvars/sw_1` to `status: 'varmala_accepted'` when `varmalaTargetUid != 'attacker_uid'`.
10. **Cancellation After 48 Hours**: Partner updating `/swayamvarMarriages/sw_1` to `status: 'cancelled'` when `request.time >= existing().cancellableUntil` or after `status == 'locked'`.
11. **Unlocking or Deleting a Permanently Locked Married Profile**: Updating `maritalStatus: 'Single'` or `marriageLocked: false` or calling `delete` on `/seekers/locked_uid` when `existing().marriageLocked == true`.
12. **Arbitrary Cross-User Seeker Status Tampering**: Updating `/seekers/victim_uid` (`maritalStatus: 'Married'`) without an atomic `/swayamvarMarriages/{sealId}` transition naming both `request.auth.uid` and `victim_uid`.
13. **Cross-User Online Presence Spoofing**: Updating `/seekers/victim_uid` (`isOnline: true`) by `attacker_uid`.
