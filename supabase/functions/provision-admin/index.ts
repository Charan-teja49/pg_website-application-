// Supabase Edge Function — provision a building admin or super admin.
//
// Only callable by an existing super admin. Creates the Supabase Auth user
// with the supplied email + password, inserts a row into `admins`, links
// them, and returns success.
//
// Body:
//   {
//     name: string,
//     email: string,            // becomes their login
//     password: string,         // welcome password
//     role: 'super' | 'building_staff',
//     assigned_building_id?: number, // required when role = building_staff
//     mobile?: string,
//   }
//
// Deploy:
//   supabase functions deploy provision-admin --no-verify-jwt
// Or paste in Dashboard → Edge Functions, toggle Verify JWT OFF.

// @ts-expect-error - Deno std import resolved at deploy time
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
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  try {
    // @ts-expect-error - Deno env in runtime
    const url = Deno.env.get('SUPABASE_URL')!;
    // @ts-expect-error
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    // @ts-expect-error
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const authHeader = req.headers.get('authorization');
    if (!authHeader) return json({ error: 'Missing Authorization' }, 401);

    // 1. Verify caller identity
    const callerClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } =
      await callerClient.auth.getUser();
    if (userErr || !userData?.user)
      return json({ error: 'Invalid token' }, 401);

    // 2. Verify caller is a super admin
    const admin = createClient(url, serviceKey);
    const { data: callerAdmin } = await admin
      .from('admins')
      .select('id, role, is_active')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();
    if (!callerAdmin || callerAdmin.role !== 'super' || !callerAdmin.is_active) {
      return json({ error: 'Only super admins can provision admins' }, 403);
    }

    const { data: owner, error: ownerError } = await admin
      .from('installation_owner').select('auth_user_id').maybeSingle();
    if (ownerError) throw ownerError;
    if (!owner) return json({ error: 'Primary owner assignment required' }, 403);

    // 3. Parse body
    const body = await req.json().catch(() => ({}));
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const role = body.role === 'super' ? 'super' : 'building_staff';
    const assignedBuildingId =
      body.assigned_building_id != null
        ? Number(body.assigned_building_id)
        : null;
    const mobile = body.mobile ? String(body.mobile) : null;

    if (!name || !email || !password) {
      return json({ error: 'name, email, password are required' }, 400);
    }
    if (password.length < 8) {
      return json({ error: 'Password must be at least 8 characters' }, 400);
    }
    if (role === 'building_staff' && !assignedBuildingId) {
      return json(
        { error: 'assigned_building_id required for building_staff' },
        400,
      );
    }

    // 4. Create a new auth user.
    // Admins do NOT get the force-change-on-first-login flag — the super
    // admin is the one setting their password, so it's intentional.
    const meta = {
      must_change_password: false,
      name,
      role,
    };

    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: false,
        user_metadata: meta,
        app_metadata: { pg_provision: { kind: 'admin', actor: userData.user.id,
          name, mobile, role, building: assignedBuildingId } },
      });

    if (createErr) {
      if (/already|registered|exist/i.test(createErr.message ?? '')) {
        return json({ error: 'Cannot provision an existing login' }, 409);
      }
      throw createErr;
    }
    const authUserId = created.user!.id;

    const { data: insertedAdmin, error: readError } = await admin.from('admins')
      .select('id').eq('auth_user_id', authUserId).single();
    if (readError) return json({ error: 'Check the staff list before retrying provisioning' }, 503);

    // Sending can be retried via Supabase Auth resend without changing the identity.
    const { error: deliveryError } = await callerClient.auth.resend({type:'signup',email});
    return json({
      confirmation_requested: !deliveryError,
      ok: true,
      created: true,
      admin_id: insertedAdmin.id,
      auth_user_id: authUserId,
      email,
    });
  } catch (err) {
    return json({ error: 'Staff provisioning failed. Check the assigned section and login.' }, 500);
  }
});
