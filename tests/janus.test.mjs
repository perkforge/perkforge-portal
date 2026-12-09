import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.mjs';
import { Sessions } from '../server/security.mjs';
const files = ['', 'index.html', 'style.css', 'app.mjs', 'model.mjs', 'workspace.mjs', 'workspace-model.mjs', 'fixture.mjs', 'session.mjs', 'sign-out.mjs'];
test('Janus document and manifest enforce cookie, policy and exact group on GET/HEAD', async t => {
 for (const policy of ['home','platform-admins']) {
  const sessions = new Sessions(); let principal = {groups:['/platform/admins','/tenants/home/viewers']};
  const app = await buildApp({accessPolicy:policy,origin:'https://portal.test'}, {sessions,verify:async token=>{if(token==='bad')throw Error();return principal;}}); t.after(()=>app.close());
  const id = sessions.create({token:'good',csrf:'fixture'},60000); const headers={cookie:`__Host-portal=${id}`};
  for(const file of files) for(const method of ['GET','HEAD']) {
   const url='/janus/'+file;
   assert.equal((await app.inject({method,url})).statusCode,401);
   assert.equal((await app.inject({method,url,headers:{authorization:'Bearer good'}})).statusCode,401);
   const r=await app.inject({method,url,headers}); assert.equal(r.statusCode,policy==='platform-admins'?200:403); assert.equal(r.headers['cache-control'],'no-store'); if(r.statusCode===200) assert.match(r.headers['content-type'],file.endsWith('.css')?/text\/css/:file.endsWith('.mjs')?/application\/javascript/:/text\/html/); assert.match(r.headers['content-security-policy'],/script-src 'self'/);
  }
  assert.equal((await app.inject({url:'/auth/session',headers})).json().janusAllowed,policy==='platform-admins');
  for(const groups of [undefined,{},[],['/platform/admins-extra'],['/tenants/home/admins']]) {principal={groups};assert.equal((await app.inject({url:'/janus/',headers})).statusCode,403);}
  principal={groups:['/platform/admins']};
  for(const url of ['/janus/private','/janus/model.test.mjs','/janus/../janus-runtime/app.mjs','/janus-runtime/app.mjs']) assert.notEqual((await app.inject({url,headers})).statusCode,200);
  const bad=sessions.create({token:'bad'},60000);assert.equal((await app.inject({url:'/janus/',headers:{cookie:`__Host-portal=${bad}`}})).statusCode,403);assert.equal(sessions.get(bad),undefined);
  const expired=sessions.create({token:'good'},-1);assert.equal((await app.inject({url:'/janus/',headers:{cookie:`__Host-portal=${expired}`}})).statusCode,401);
  if(policy==='platform-admins'){assert.equal((await app.inject({url:'/janus',headers})).headers.location,'/janus/');const logout=await app.inject({method:'POST',url:'/auth/logout',headers:{...headers,origin:'https://portal.test','x-csrf-token':'fixture'}});assert.equal(logout.statusCode,200);}
  sessions.delete(id);assert.equal((await app.inject({url:'/janus/',headers})).statusCode,401);
 }
});
