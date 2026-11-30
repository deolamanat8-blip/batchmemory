import {createServer} from 'node:http';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {openDatabase,migrateDatabase} from './sqlite.mjs';
import {createLocalAuth} from './local-auth.mjs';

export function standaloneHandler({worker,db,auth}){
 return async request=>{
  const url=new URL(request.url);
  if(url.pathname==='/healthz'){try{db.sqlite.prepare('SELECT 1').get();return Response.json({ok:true});}catch{return Response.json({ok:false},{status:503});}}
  const authResponse=await auth.handle(request);if(authResponse)return authResponse;
  const user=auth.user(request);
  if(!user){if(url.pathname.startsWith('/api/'))return Response.json({error:'Your local sign-in has expired. Reload the page to sign in. Your unconfirmed input is not saved.'},{status:401,headers:{'Cache-Control':'no-store'}});return new Response(null,{status:303,headers:{Location:'/auth/login','Cache-Control':'no-store'}});}
  const headers=new Headers(request.headers);for(const key of [...headers.keys()])if(key.startsWith('oai-authenticated-user-'))headers.delete(key);
  headers.set('oai-authenticated-user-id',user.id);headers.set('oai-authenticated-user-email',user.email);headers.set('oai-authenticated-user-full-name',encodeURIComponent(user.name));headers.set('oai-authenticated-user-full-name-encoding','percent-encoded-utf-8');
  const response=await worker.fetch(new Request(request,{headers}),{DB:db,BOOTSTRAP_OWNER_EMAIL:auth.ownerEmail()},{});
  if(url.pathname==='/api/state'&&response.ok){const state=await response.json();return Response.json({...state,authMode:'local'},{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}
  return response;
 };
}

export async function startStandalone({port=Number(process.env.PORT||3000),host=process.env.HOST||'127.0.0.1',dataDirectory=process.env.DATA_DIR||'.work/docker-data',appOrigin=process.env.APP_ORIGIN||'',quiet=false}={}){
 mkdirSync(dataDirectory,{recursive:true});const db=openDatabase(path.join(dataDirectory,'batchmemory.sqlite'));migrateDatabase(db);const auth=createLocalAuth(db);
 const {default:worker}=await import('../dist/server/index.js');const handle=standaloneHandler({worker,db,auth});
 const server=createServer(async(req,res)=>{try{
  const hostname=req.headers.host||'';if(appOrigin?hostname!==new URL(appOrigin).host:! /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(hostname)){res.writeHead(403);res.end('Unrecognized host. Configure APP_ORIGIN for your reverse proxy.');return;}
  const url=(appOrigin||'http://'+hostname)+req.url;let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>65536){res.writeHead(413);res.end('Request exceeds 64 KB.');return;}chunks.push(chunk);}
  const response=await handle(new Request(url,{method:req.method,headers:req.headers,...(chunks.length?{body:Buffer.concat(chunks)}:{})}));res.writeHead(response.status,Object.fromEntries(response.headers));
  if(response.body)for await(const chunk of response.body)res.write(Buffer.from(chunk));res.end();
 }catch{if(!res.headersSent)res.writeHead(500);res.end('The request could not be completed.');}});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve);});
 if(!quiet){console.log('BatchMemory: http://localhost:'+port);if(auth.bootstrapRequired())console.log('First-run administrator setup code: '+auth.bootstrapCode);}
 let closing=false;const close=async()=>{if(closing)return;closing=true;await new Promise(resolve=>server.close(resolve));db.close();};
 return {server,db,auth,close};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){const app=await startStandalone();for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void app.close().then(()=>process.exit(0));});}
