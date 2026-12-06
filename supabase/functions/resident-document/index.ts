import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Cache-Control': 'no-store' };
const reply = (status: number, body: object) => Response.json(body, { status, headers });
const limit = 5 * 1024 * 1024;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }
    });
    const {data:{user}} = await caller.auth.getUser();
    if (!user) return reply(401,{error:'Sign in again'});
    const query = new URL(req.url).searchParams;
    const id = Number(query.get('student'));
    const operation = query.get('action');
    const {data:staff} = await caller.from('admins').select('role,assigned_building_id').eq('auth_user_id',user.id).eq('is_active',true).maybeSingle();
    const {data:resident} = await caller.from('students').select('id,building_id,aadhaar_image_url').eq('id',id).maybeSingle();
    if (!staff || !resident || (staff.role !== 'super' && (!staff.assigned_building_id || staff.assigned_building_id !== resident.building_id))) return reply(403,{error:'Document access denied'});
    const service = createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const bucket = service.storage.from('aadhaar');
    const previous = resident.aadhaar_image_url;
    const canonical = previous && new RegExp('^'+id+'/[0-9a-f-]{36}$').test(previous);
    if (previous && !canonical) return reply(409,{error:'Operator migration is required for this legacy document'});
    if (operation === 'view') {
      if (!previous) return reply(200,{url:null});
      const {data,error} = await bucket.createSignedUrl(previous,60);
      return error ? reply(503,{error:'Document unavailable'}) : reply(200,{url:data.signedUrl});
    }
    let path: string | null = null;
    if (operation === 'upload') {
      if (Deno.env.get('PG_RETAIN_DOCUMENTS') !== 'yes') return reply(403,{error:'Document collection is disabled'});
      const size = Number(req.headers.get('content-length'));
      if (size > limit) return reply(413,{error:'Image exceeds 5 MiB'});
      const reader = req.body?.getReader();
      if (!reader) return reply(400,{error:'Choose an image'});
      const chunks: Uint8Array[] = [];
      let length = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        length += part.value.byteLength;
        if (length > limit) { await reader.cancel(); return reply(413,{error:'Image exceeds 5 MiB'}); }
        chunks.push(part.value);
      }
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
      const png = [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
      const jpeg = bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
      if (!png && !jpeg) return reply(415,{error:'Choose a PNG or JPEG image'});
      path = id+'/'+crypto.randomUUID();
      const {error} = await bucket.upload(path,bytes,{contentType:png?'image/png':'image/jpeg',cacheControl:'0'});
      if (error) return reply(503,{error:'Upload failed'});
    } else if (operation !== 'remove') return reply(400,{error:'Unknown action'});
    const {error} = await service.rpc('set_resident_document',{p_actor:user.id,p_student:id,p_previous:previous,p_path:path});
    if (error) return reply(409,{error:'Refresh the resident profile before retrying'});
    if (previous && (await bucket.remove([previous])).error) return reply(503,{error:'Document detached. Operator cleanup is pending.'});
    return reply(200,{ok:true});
  } catch { return reply(503,{error:'Document service unavailable'}); }
});
