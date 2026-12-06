# Primary owner rollout and recovery

Use one client-owned Supabase project per operator. The owner is the active superadmin explicitly linked by Auth UUID in installation_owner. Role alone only grants delegated administration.

## Upgrade

1. Schedule a maintenance window, block application access including direct Data API and Edge requests, and drain in-flight requests. Hiding the frontend alone leaves old functions callable. Take a restorable database and Auth backup. Record the currently deployed function and frontend revisions.
2. Independently verify the customer's authority and the exact existing Auth UUID. Confirm that the admins row linked to it belongs to the same person, is active, and has the super role. Never select by creation order.
3. Apply migrations through 0011, then 0012_primary_owner.sql. Migration 0010 now explicitly qualifies public.pg_config for clean installs. An already applied 0010 does not need replay. The initially empty owner table blocks updates and deletes for every administrator.
4. Replace provision-admin, provision-student and reset-admin-password together and install the matching frontend before reopening traffic.
5. From a trusted database operator session run the following parameterized statement, binding the verified UUID. The primary key permits a single assignment. A duplicate assignment is an error.

```sql
insert into public.installation_owner(auth_user_id) values ($1::uuid);
```

6. Verify the owner can sign in and open the portal, the delegated super sees the protected badge, and the delegated super can manage a fictional ordinary staff account on staging. Reopen only after checking the release on the disposable installation.

## Fresh installation

Apply the schema before exposing the project. Versions 0002 and 0004 are reserved on clean installations. Their original demo SQL is retained in supabase/demo for historical upgrade testing. For the initial owner, create a confirmed Auth user under operator control and insert a new active superadmin row linked to its exact UUID, then assign it in the same database transaction as the profile insert. Never reuse a seed login. For an existing installation requiring repair of an unlinked profile, resolve the identity mapping in maintenance before applying 0012.

## Access loss and rollback

Verify the owner's identity and authority using the client's offline handover contacts. A trusted Auth operator can restore access to that exact UUID, revoke sessions and arrange private credential delivery. Verify a fresh sign-in and the original profile linkage and record who authorized and performed recovery. Do not create a replacement owner or change the owner UUID as a password-recovery shortcut.

Database owners, cloud-console operators and holders of Auth administration secrets sit inside the infrastructure trust boundary. They can change passwords, privileges or schema outside application controls. Restrict and audit those credentials.

If rollout fails, keep management traffic closed. Prefer a forward repair with the guard and owner row in place. Restoring only an old Edge Function reopens the Auth takeover path even if the database guard remains. If the whole release must be reversed, restore the matching backup, functions and client in maintenance, reconcile later writes separately, and keep vulnerable management endpoints inaccessible.

## Regression checks

From the application root, run the locked pnpm install, pnpm typecheck and pnpm build. Run node scripts/test-owner-functions.mjs for the Edge handler tests with a fictional service adapter. For the isolated PostgreSQL tests, supply the file URL of the installed PGlite 0.6.1 module to node scripts/test-owner-db.mjs, once without flags and once with --upgrade. The browser check takes the Playwright Core module URL as its first argument and uses an installed Edge browser and a fixture build configured with http://localhost:54321 and a public test key. It intercepts every network request.

The separate scripts/test-owner-local.mjs integration check uses the actual local Auth, REST and deployed Edge services. It requires an empty disposable Auth store, all migrations applied, all three functions served, psql on PATH, and local credentials in PG_TEST_DATABASE_URL, PG_TEST_ANON_KEY and PG_TEST_SERVICE_KEY. Set PG_TEST_DISPOSABLE=yes. The script accepts only loopback ports 54321 and 54322 and leaves its fictional accounts in that disposable installation. Run it before any customer deployment.
