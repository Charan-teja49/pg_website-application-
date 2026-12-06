# Deploy and hand over a PG installation

## Clean install

1. Give the client ownership of their DNS, Cloudflare account, Supabase organization, billing and recovery mailbox. Use separate staging and production projects per business. Record who may authorize recovery or production changes. Enable MFA for operators.
2. Use Node 22 or 24 and pnpm 10.30.3. Run commands in the folder containing `package.json` and `supabase/migrations`. Set only the intended project URL and public Supabase key in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Run `pnpm install --frozen-lockfile`, then `pnpm release:check`. A service-role key belongs only in trusted infrastructure.
3. Verify the destination project reference in the client dashboard. From the release directory run `pnpm exec supabase link --project-ref <verified-ref>`, then `pnpm exec supabase migration list` and `pnpm exec supabase db push --dry-run`. In the approved maintenance window run `pnpm exec supabase db push`. The ordered migration directory is the production source. Versions 0002 and 0004 reserve historical numbers. Demo SQL lives outside that directory.
4. Disable public Auth signups, enable secure email changes, set the Site URL and explicit redirect allowlist. Create the owner's Auth login through the operator console and verify the human and Auth UUID independently. In one operator SQL transaction insert the linked active super profile and singleton. Bind the parameters below using an operator client.

   ```sql
   begin;
   insert into public.admins(auth_user_id,username,name,role,is_active)
   values ($1::uuid,$2,$3,'super',true);
   insert into public.installation_owner(auth_user_id) values ($1::uuid);
   commit;
   ```
5. Enter the client's building catalogue and rates using the operator console. Each building needs a unique code, name, short name and yearly fee. The legacy catalogue uses four layout codes. Use the appropriate layout for the client's buildings and review room labels before exposing vacancies. Use Settings for fees, layout and property contact details. Set the document-retention choice before admitting residents.
6. Deploy each function in `supabase/functions` with an `index.ts` using `pnpm exec supabase functions deploy <name> --project-ref <verified-ref>`. The functions authenticate the caller themselves where required. Follow the recovery configuration below. Service keys remain in Supabase.
7. Configure Cloudflare Pages with this application directory as root, `pnpm build` as the build command and `dist` as output. Set the frontend variables separately for preview and production. The included `public/_redirects` handles SPA deep links. On Vercel use the same root, build and output with the included rewrite. Add the client's custom domain in Pages, follow the displayed DNS record and verify HTTPS. [Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/build-configuration/)
8. Test as anonymous, resident, building staff, delegated superadmin and owner on the staging domain. Verify direct navigation and refresh on login, recovery, staff, resident admission, payments and visitor pages. Record a fictional partial rent payment, print a receipt, request a visit, approve it, move out and sign out. Switch production DNS only after the client approves.

## Existing customer upgrade

1. Inventory applied migration versions, old functions, Auth providers and custom triggers. Compare receipts with fee totals, check both sides of bed assignments, duplicate occupied beds and multiple open allocation-history entries. Stop writes and drain pending requests across the API and Edge before changes. Obtain the verified owner UUID out of band.
2. Back up Auth and database data, Storage object bytes, backend configuration and deployed code. Rehearse the upgrade and restore in a separate staging project. Preserve existing data including rows that resemble fixtures.
3. Link the verified target and inspect `migration list` and `db push --dry-run`. If the customer used manual SQL, compare each applied version with the actual schema before recording its migration history. Apply only missing versions in order. Resolve conflicting historical assignments with the client before retrying a failed unique-index migration.
4. If the singleton is empty, insert the independently verified active superadmin UUID using the assignment statement in [the owner guide](primary-owner.md). Preserve an existing owner row. The transition blocks destructive staff changes. Deploy the matching functions and frontend before reopening traffic.
5. Review `select * from public.payment_reconciliation` through an authorized staff session. Retain a copy for the client's private accounting review. Each discrepancy blocks a new receipt for that resident. Investigate source receipts and opening balances before any approved correction. To correct an erroneous recorded payment, a superadmin selects **Reverse**, supplies a reason, then records the replacement. The ledger retains both entries.
6. Review every legacy document reference separately as described below. Verify the primary owner can sign in with their existing credentials after the upgrade and the delegated administrator can manage a fictional staff profile on staging. Reopen the installation after acceptance.

## Document retention and restoration

Leave `PG_RETAIN_DOCUMENTS` unset and `VITE_RETAIN_DOCUMENTS=no` to disable image collection. Enable retention using the server-side function secret `PG_RETAIN_DOCUMENTS=yes` and a matching public UI flag only with the client's approval. Aadhaar number and image are optional. Active staff assigned to the resident's building and active superadmins can obtain a one-minute viewing link. Treat a link as confidential until expiry.

For legacy uploads, keep the bucket private. Inventory object names and database references privately, strip only the verified project's known Storage URL prefix and query part, and independently establish the resident mapping. Quarantine ambiguous, duplicate, external or missing references. Copy each verified image to a new opaque key in its resident's numeric directory, compare byte hashes, then update that resident's reference in an operator transaction conditional on its original value. Test access from two buildings. Remove the old object through the Storage API only after verifying that no record refers to it. Purge any previously public cache with the hosting provider.

Removal from the resident edit form detaches the current image and requests object deletion. Inspect `hostel_private.document_removals` and compare the private bucket inventory to references for uploads interrupted before attachment. Retry confirmed unreferenced object deletion via the Storage API and retire verified queue entries. Document who may inspect retained files and how long the client keeps backups. Removal from primary storage does not erase prior backup copies.

Back up object bytes and their paths separately from database backups. Store encrypted copies with client-controlled access. In staging restore the database and Auth, recreate private bucket settings, restore bytes under the same paths, compare digests and exercise an authorized sign-in, receipt and file retrieval. Record restore time and latest recoverable transaction. Review backup retention with the client. [Supabase backup coverage](https://supabase.com/docs/guides/platform/backups)

## Verified-channel recovery

Staff recover through their confirmed Supabase Auth email. New staff must confirm the mailbox. On upgrades, independently verify legacy auto-confirmed staff mailboxes with the customer because the historical confirmation flag was set by provisioning code. Review accounts that may still use a historical shared password and arrange individual credential rotation. Identify the owner by Auth UUID throughout.

Configure client-owned SMTP in **Supabase Auth**, install the recovery email template from `supabase/templates/recovery.html`, and use the Supabase project setting for code length, expiry and rate limits. Use eight digits, a ten-minute email expiry, at least 60 seconds between sends and provider verification limits. In Edge secrets set `PG_RECOVERY_EMAIL=yes` only after an authorized staging mailbox test. Keep the Email provider enabled and public signups disabled. Enable signup email confirmation and secure email changes.

Residents use a synthetic email solely for password sign-in. To offer SMS, the client must authorize a supported provider, sender and cost, then install its credentials in Supabase Auth. Enable phone verification, set the native SMS expiry to ten minutes or less, set `PG_RECOVERY_SMS=yes` in the function environment and `VITE_SMS_RECOVERY=yes` in the frontend. The resident signs in and opens **Recovery mobile** to verify their number. Contact numbers on admission forms never establish a recovery channel. Test enrollment, recovery, mobile delivery and cost controls with an authorized provider sandbox first. With SMS disabled an operator handles access loss.

The public `recover-access` function accepts anonymous requests. Deploy it with gateway JWT verification disabled as specified in `supabase/config.toml`. The service verifies a native Auth code and changes the password with that verified user's session. Its per-account limits are five verification attempts per challenge, one send per minute, and three sends per 15 minutes. Supabase Auth also exposes its own endpoints, so configure its native expiry, resend and verification limits on the hosted project. After a successful change, global logout revokes refresh sessions. Previously issued access JWTs can remain valid until expiry. Use the documented 15-minute access-token lifetime or a shorter value appropriate to the client.

## Repeat the release rehearsal

Use an unused local CLI workspace with project ID beginning `pg-release-`, Docker, the default loopback ports and an empty Auth store. Supply a local-only Edge environment file containing `PG_RETAIN_DOCUMENTS=yes` and `PG_RECOVERY_EMAIL=yes`. Keep hosted SMTP/SMS credentials out of the rehearsal. Run `pnpm exec supabase start`, then `pnpm exec supabase functions serve --no-verify-jwt --env-file <local-test-env>` in a separate terminal. Use the local mail catcher. Provide the local anon and service keys privately as `PG_TEST_ANON_KEY` and `PG_TEST_SERVICE_KEY`. Set `PG_TEST_PROJECT` to the exact local project ID and `PG_TEST_DISPOSABLE=yes`.

Run `pnpm release:check`, then `pnpm test:local`. The latter requires an unassigned installation, creates fictional accounts and a private restored object, and waits for a signed link to expire. Run `node scripts/test-recovery-local.mjs` on the resulting dataset. With Vite running on loopback port 5173 against that same project and Microsoft Edge installed, run `node scripts/test-portal-local.mjs`. The separate staff-screen regression uses an intercepted fixture build configured with `http://localhost:54321`. Restore a database dump to a different empty staging database with roles able to restore the Auth and Storage schemas; compare linked profiles, receipts, grants, owner UUID and object bytes before accepting a release.

## Operations and rollback

Monitor failed Auth, Edge and API requests, backup freshness and storage capacity. Log operation, timestamp and status. Never log request bodies, tokens, OTPs, signed links or identity documents. Keep an incident contact and an offline copy of the owner-recovery procedure. After a partial rollout, keep writes closed and repair forward. For rollback recover a matched database, functions and frontend release, then reconcile writes since the backup before reopening.

## Release evidence and remaining staging checks

The disposable local tests exercised real Auth, PostgREST, Edge, Storage and PostgreSQL. The mobile browser admitted a fictional resident with a bed, recorded a fractional rent payment, rendered a printable receipt, changed the initial password, filed a complaint and visitor request, and signed out. Backend tests exercised cross-building denial, concurrent writes, owner protection, recovery-code throttling and a time-expired file link. Email delivery went to the local Mailpit inbox. On the final local database restore, the source and restored database each contained 17 Auth users, one owner, seven linked residents, eight receipts and one Storage metadata row. An independent race on the restored copy admitted exactly one of two concurrent owner assignments. A local adapter exercised the resident SMS handler without carrier delivery. The dependency lockfile, type-check, Vite build, clean schema and historical upgrade tests passed.

Before production, repeat delivery on the client's SMTP and any approved SMS provider, rehearse the customer's actual upgrade, verify DNS and HTTPS on the chosen host, and agree backup retention. The registrar, provider accounts and production changes require the client's authorization. The release uses Vite 6.4 and React Router 7. Recharts 2 is deprecated. Plan its major-version upgrade separately. The registry dependency audit was blocked by automatic approval review because it sends dependency metadata outside the workspace.

## First client sign-off

- [ ] Client owns billing, domain, backend and recovery contacts.
- [ ] Staging restore and clean/upgrade tests completed with fictional records.
- [ ] Owner UUID verified and protected, delegated staff assigned to the correct sections.
- [ ] Property identity, fees, capacity and document policy approved.
- [ ] Public vacancy, resident login, admission, allocation, rent, receipts, requests and sign-out tested on mobile.
- [ ] Recovery channel enrolled and tested with authorized test recipients.
- [ ] Client receives training, release version, backup schedule, credential custody and emergency contacts.
- [ ] Client approves production migration, deployment and DNS cutover.
