# Resident onboarding

Admit the resident from the staff portal. An individual initial password enables their login. Staff may leave it blank and enable access by editing the resident later. On first sign-in, the resident chooses a personal password. Auth creation and profile linking share a transaction. Investigate duplicate identities through the operator procedure.

For a scoped batch, provide a private JSON array with one student_id and distinct initial_password per resident on standard input to scripts/provision-auth.mjs. Set the explicit project URL, expected host, public key and staff access token. Keep the input out of logs, shell history and source control.

See [client deployment and recovery](../docs/client-release.md).
