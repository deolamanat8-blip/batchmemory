import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readdirSync,unlinkSync,rmdirSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {openDatabase,migrateDatabase} from '../server/sqlite.mjs';
import {createLocalAuth} from '../server/local-auth.mjs';
import {standaloneHandler} from '../server/standalone.mjs';
import {handleApi} from '../server/api.mjs';

const password='QA-only-long-password-42!',code='qa-only-bootstrap-code';
function fixture(t,filename=':memory:'){
 const db=openDatabase(filename);migrateDatabase(db);let now=Date.now();const auth=createLocalAuth(db,{bootstrapCode:code,clock:()=>now});
 const handle=standaloneHandler({db,auth,worker:{fetch:(request,env)=>handleApi(request,env)}});let cookie='';
 t.after(()=>db.close());
 return {db,auth,setClock:v=>{now=v;},async request(url,{method='GET',body,headers={},signed=true}={}){
  const response=await handle(new Request('http://localhost:3000'+url,{method,headers:{...(signed&&cookie?{cookie}:{}),...(method==='POST'?{origin:'http://localhost:3000'}:{}),...headers},...(body!==undefined?{body}:{})}));
  const set=response.headers.get('set-cookie');if(set)cookie=set.split(';')[0];return response;
 },async setup(){return this.request('/auth/setup',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,email:'qa-owner@example.invalid',name:'QA owner',password}).toString()});},api(url,payload,headers={}){return this.request('/api'+url,{method:payload===undefined?'GET':'POST',headers:{...(payload===undefined?{}:{'content-type':'application/json','x-batchmemory-request':'1'}),...headers},...(payload===undefined?{}:{body:JSON.stringify(payload)})});}};
}

test('Docker starts empty, requires local sign-in, and ignores spoofed gateway identity headers',async t=>{
 const f=fixture(t);const unauth=await f.api('/state',undefined,{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'qa-owner@example.invalid'});assert.equal(unauth.status,401);
 assert.equal((await f.request('/')).status,303);assert.equal((await f.request('/healthz')).status,200);
 const setup=await f.setup();assert.equal(setup.status,303);assert.match(setup.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
 const initial=await (await f.api('/state')).json();assert.equal(initial.authMode,'local');assert.equal(initial.canSetup,true);assert.deepEqual(initial.records,[]);assert.deepEqual(initial.batches,[]);
 assert.equal((await f.api('/setup',{name:'Isolated Docker QA unit'})).status,201);
 const state=await (await f.api('/state',undefined,{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'other@example.invalid'})).json();assert.equal(state.user.email,'qa-owner@example.invalid');assert.equal(state.role,'Administrator');
 const row=f.db.sqlite.prepare('SELECT * FROM docker_accounts').get();assert.notEqual(row.password_hash,password);assert.equal(row.password_hash.length,128);
});
test('local auth rejects wrong setup code, short passwords, cross-origin forms, repeated setup, and bad credentials',async t=>{
 const f=fixture(t);assert.equal((await f.request('/auth/login')).headers.get('referrer-policy'),'same-origin');const post=data=>f.request('/auth/setup',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,email:'qa-owner@example.invalid',name:'QA owner',password,...data}).toString()});
 assert.equal((await post({code:'wrong'})).status,403);assert.equal((await post({password:'short'})).status,400);assert.equal((await f.setup()).status,303);assert.equal((await f.setup()).status,409);
 const login={method:'POST',signed:false,headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({email:'qa-owner@example.invalid',password:'wrong'}).toString()};
 assert.equal((await f.request('/auth/login',login)).status,401);assert.equal((await f.request('/auth/login',{...login,headers:{...login.headers,origin:'https://attacker.invalid'}})).status,403);
 assert.equal((await f.request('/auth/logout',{method:'POST'})).status,303);assert.equal((await f.api('/state')).status,401);
});
test('local accounts do not gain a workspace role just by signing in; expiry removes session access',async t=>{
 const f=fixture(t);await f.setup();await f.api('/setup',{name:'Isolated Docker QA unit'});
 f.auth.createAccount({email:'qa-staff@example.invalid',name:'QA staff',password});
 const login=await f.request('/auth/login',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({email:'qa-staff@example.invalid',password}).toString()});assert.equal(login.status,303);
 assert.equal((await (await f.api('/state')).json()).role,null);assert.equal((await f.api('/machines',{id:3,name:'Forbidden'})).status,403);
 f.setClock(Date.now()+28800001);assert.equal((await f.api('/state')).status,401);
});
test('SQLite migrations and real records persist after closing and reopening the Docker database',async()=>{
 mkdirSync('.work',{recursive:true});const directory=mkdtempSync(path.resolve('.work','standalone-test-')),filename=path.join(directory,'records.sqlite');let db;
 try{db=openDatabase(filename);migrateDatabase(db);db.sqlite.prepare('INSERT INTO machines (id,name) VALUES (?,?)').run(7,'Persisted QA machine');db.close();db=openDatabase(filename);migrateDatabase(db);assert.equal(db.sqlite.prepare('SELECT name FROM machines WHERE id=7').get().name,'Persisted QA machine');assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM incidents').get().count,0);}finally{db?.close();for(const name of readdirSync(directory))unlinkSync(path.join(directory,name));rmdirSync(directory);}
});
