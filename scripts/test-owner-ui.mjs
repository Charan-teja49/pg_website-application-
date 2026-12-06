import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const { chromium } = await import(process.argv[2] || 'playwright-core');
const browser = await chromium.launch({channel:'msedge', headless:true});
try {
  const page = await browser.newPage();
  const owner = randomUUID(), delegated = randomUUID();
  const profiles = [owner, delegated, randomUUID()].map((id,i)=>({
    id:i+1, auth_user_id:id, username:'fixture-'+i, name:'Fixture '+i,
    is_active:true, role:i<2?'super':'building_staff', assigned_building_id:null
  }));
  let assigned = true;
  const user = {id:delegated, email:'fixture@example.invalid',user_metadata:{}};
  await page.addInitScript(({user})=>{
    localStorage.setItem('sb-localhost-auth-token',JSON.stringify({
      user,access_token:'fixture',refresh_token:'fixture',token_type:'bearer',expires_at:Math.floor(Date.now()/1000)+3600
    }));
  },{user});
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin==='http://localhost:54321'){
      const table=u.pathname.split('/').pop();
      const rows=table==='admins' ? (u.searchParams.has('auth_user_id') ? profiles[1] : profiles)
        : table==='installation_owner' ? (assigned?[{auth_user_id:owner}]:[])
        : table==='pg_config' ? {id:1,name:'Fixture PG'} : [];
      if (route.request().method()==='DELETE') return route.fulfill({status:403,json:{message:'Fixture database denied this operation'}});
      return route.fulfill({json:rows});
    }
    if(u.origin!=='http://fixture.invalid') return route.abort();
    const asset=u.pathname.startsWith('/assets/');
    const file=asset?u.pathname.slice(1):'index.html';
    const body=await readFile(new URL('../dist/'+file,import.meta.url));
    return route.fulfill({body,contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html'});
  });
  await page.goto('http://fixture.invalid/admin/staff');
  const row=page.getByRole('row').filter({hasText:'Primary owner'});
  await row.waitFor({timeout:10000});
  for(const title of ['Delete','Disable','Reset password']) assert.ok(await row.getByTitle(title).isDisabled());
  const ordinary=page.getByRole('row').filter({hasText:'Fixture 2'});
  assert.ok(await ordinary.getByTitle('Delete').isEnabled());
  page.on('dialog',dialog=>dialog.accept());
  await ordinary.getByTitle('Delete').click();
  await page.getByText(/Fixture database denied this operation/).first().waitFor();
  assigned=false;
  await page.reload();
  await page.getByRole('status').filter({hasText:'Staff management is paused'}).waitFor();
  assert.ok(await page.getByRole('button',{name:'Add staff'}).isDisabled());
  console.log('PASS: staff screen, owner controls, backend denial and unassigned state');
} finally {await browser.close();}
