import { createClient } from '@supabase/supabase-js';
const { SUPABASE_URL: url, SUPABASE_SERVICE_KEY: key, PG_EXPECTED_HOST: host } = process.env;
if (!url || !key || new URL(url).host !== host) throw Error('Set the project URL, expected host and server key.');
const storage = createClient(url,key,{auth:{persistSession:false}}).storage;
const options = {public:false,fileSizeLimit:5242880,allowedMimeTypes:['image/jpeg','image/png']};
const {data:buckets,error} = await storage.listBuckets();
if(error) throw Error('Bucket inventory unavailable');
const write = buckets.some(b=>b.id==='aadhaar') ? await storage.updateBucket('aadhaar',options) : await storage.createBucket('aadhaar',options);
if(write.error) throw Error('Document bucket setup failed');
const {data:bucket,error:readError} = await storage.getBucket('aadhaar');
if(readError || bucket.public !== false || Number(bucket.file_size_limit)!==options.fileSizeLimit ||
 JSON.stringify(bucket.allowed_mime_types?.sort())!==JSON.stringify(options.allowedMimeTypes)) throw Error('Document bucket verification failed');
console.log('Private document bucket configuration verified.');
