// @ts-expect-error - Deno standard library import resolved at deploy time
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
// @ts-expect-error - esm.sh import resolved at deploy time
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'POST only' }, 405);
  }

  try {
    // @ts-expect-error - Deno global available in the function runtime
    const url = Deno.env.get('SUPABASE_URL')!;
    // @ts-expect-error
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    // @ts-expect-error
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return json({ error: 'Missing Authorization header' }, 401);
    }

    // -- 1. Verify caller is a real authenticated user
    const callerClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } =
      await callerClient.auth.getUser();
    if (userErr || !userData?.user) {
      return json({ error: 'Invalid auth token' }, 401);
    }

    // -- 2. Check caller is an admin
    const admin = createClient(url, serviceKey);
    const { data: adminRow } = await admin
      .from('admins')
      .select('id, role, is_active, assigned_building_id')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();
    if (!adminRow?.is_active) {
      return json(
        { error: 'Caller is not an admin' },
        403,
      );
    }

    // -- 3. Read body
    const body = await req.json().catch(() => ({}));
    const studentId = Number(body.student_id);
    const welcomePwd = String(body.initial_password ?? '');
    if (!studentId) {
      return json({ error: 'student_id is required' }, 400);
    }

    // -- 4. Load the student
    const { data: student, error: sErr } = await admin
      .from('students')
      .select('id, mobile, name, auth_user_id, building_id')
      .eq('id', studentId)
      .maybeSingle();
    if (sErr) throw sErr;
    if (!student) return json({ error: 'Student not found' }, 404);

    if (adminRow.role !== 'super' && (adminRow.assigned_building_id == null ||
        adminRow.assigned_building_id !== student.building_id)) {
      return json({ error: 'Student is outside your section' }, 403);
    }
    if (student.auth_user_id) {
      return json({
        ok: true,
        already_provisioned: true,
        auth_user_id: student.auth_user_id,
        email: `${student.mobile}@pg.local`,
      });
    }

    if (welcomePwd.length < 12 || welcomePwd.length > 128) return json({ error: 'Choose an individual initial password of 12 to 128 characters' }, 400);
    const email = `${student.mobile}@pg.local`;
    const meta = {
      must_change_password: true,
      mobile: student.mobile,
      name: student.name,
    };

    // -- 5. Create a new auth user

    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email,
        password: welcomePwd,
        email_confirm: true,
        user_metadata: meta,
        app_metadata: { pg_provision: { kind: 'student', actor: userData.user.id, student: studentId } },
      });

    if (createErr) {
      if (/already|registered|exist/i.test(createErr.message ?? '')) {
        return json({ error: 'Cannot provision an existing login' }, 409);
      }
      throw createErr;
    }
    const authUserId = created.user!.id;
    const {data:linked} = await admin.from('students').select('id').eq('id',studentId).eq('auth_user_id',authUserId).maybeSingle();
    if (!linked) return json({error:'Profile linkage unavailable. Ask the operator to check migrations.'},503);

    return json({
      ok: true,
      auth_user_id: authUserId,
      email,
    });
  } catch (err) {
    return json({ error: 'Provisioning failed. Refresh the resident profile before retrying.' }, 500);
  }
});
