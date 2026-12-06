// Clear `must_change_password` on every row in the `admins` table.
// Run this whenever you've added a new admin via the Staff page BEFORE the
// updated provision-admin function was redeployed — it makes sure they
// don't see the first-login change-password modal.
//
//   $env:SUPABASE_SERVICE_KEY = "ey..."
//   node scripts/reset-admin-flag.mjs

const SUPABASE_URL =
  process.env.SUPABASE_URL;
if (!SUPABASE_URL || new URL(SUPABASE_URL).host !== process.env.PG_EXPECTED_HOST) throw Error('Set SUPABASE_URL and matching PG_EXPECTED_HOST.');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('ERROR: SUPABASE_SERVICE_KEY env var required.');
  process.exit(1);
}

const H = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
};

async function main() {
  const ownerResponse = await fetch(new URL('/rest/v1/installation_owner?select=auth_user_id', SUPABASE_URL), { headers: H });
  if (!ownerResponse.ok) throw new Error('Owner lookup failed');
  const owners = await ownerResponse.json();
  if (owners.length !== 1) throw new Error('Primary owner assignment required');
  const r = await fetch(
    `${SUPABASE_URL}/rest/v1/admins?select=id,name,role,auth_user_id,username&auth_user_id=not.is.null`,
    { headers: H },
  );
  const admins = await r.json();
  if (!Array.isArray(admins) || admins.length === 0) {
    console.log('No admins with auth_user_id found.');
    return;
  }
  console.log(`Resetting must_change_password=false for ${admins.length} admin(s):\n`);

  for (const a of admins) {
    if (a.auth_user_id === owners[0].auth_user_id) continue;
    const res = await fetch(
      `${SUPABASE_URL}/auth/v1/admin/users/${a.auth_user_id}`,
      {
        method: 'PUT',
        headers: H,
        body: JSON.stringify({
          user_metadata: {
            must_change_password: false,
            name: a.name,
            role: a.role,
          },
        }),
      },
    );
    if (!res.ok) throw new Error('Admin metadata update failed');
  }
}

main().catch((e) => {
  console.error('Operation failed. Review the project configuration and permissions.');
  process.exit(1);
});
