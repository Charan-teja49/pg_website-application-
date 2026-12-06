// Bulk importer uses the same authenticated, scoped endpoint as the staff UI.
const { SUPABASE_URL: url, SUPABASE_ANON_KEY: key, PG_STAFF_ACCESS_TOKEN: token } = process.env;
if (!url || !key || !token) throw new Error('Explicit project URL, public key and active staff session are required.');
const headers = { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

if (new URL(url).host !== process.env.PG_EXPECTED_HOST) throw Error('Verify the intended project host.');
// Read individual initial passwords from a private operator-supplied stream.
let input = '';
for await (const chunk of process.stdin) input += chunk;
let rows;
try { rows = JSON.parse(input); } catch { throw Error('Provide a JSON array on stdin'); }
if (!Array.isArray(rows) || rows.some(row => !Number.isSafeInteger(row.student_id) || typeof row.initial_password !== 'string' || row.initial_password.length < 12)
    || new Set(rows.map(row=>row.initial_password)).size !== rows.length) throw Error('Each resident requires an ID and a unique individual password.');
let failed=0;
for (const { student_id, initial_password } of rows) {
  const res=await fetch(new URL('/functions/v1/provision-student',url),{method:'POST',headers,body:JSON.stringify({student_id,initial_password})});
  if (!res.ok) failed++;
}
console.log('Provisioning failures:',failed);
if(failed)process.exitCode=1;
