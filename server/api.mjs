const roles=['Administrator','Operator','Production manager','Quality engineer'];
export class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new HttpError(status,message);};
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'Cookie'}});
const text=(value,name,max=200,required=true)=>{if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))fail(400,`${name} is required and must be at most ${max} characters.`);return value.trim();};
const optional=(v,name,max=200)=>v===undefined||v===null?'':text(v,name,max,false);
const bool=(v,name)=>{if(v!==null&&typeof v!=='boolean')fail(400,`${name} must be true, false, or unknown.`);return v;};
const integer=(v,name,min=1,max=1000000)=>{if(!Number.isInteger(v)||v<min||v>max)fail(400,`${name} must be a whole number between ${min} and ${max}.`);return v;};
function identity(request){const id=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email');if(!id||!email)fail(401,'Sign in with ChatGPT to access this workspace.');let name=request.headers.get('oai-authenticated-user-full-name')||email;if(request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){try{name=decodeURIComponent(name);}catch{name=email;}}return {id,email:email.toLowerCase().trim(),name};}
async function body(request){if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'Use application/json.');if(request.headers.get('x-batchmemory-request')!=='1')fail(403,'Missing request verification header.');const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)fail(403,'Cross-origin writes are not allowed.');if(request.headers.get('sec-fetch-site')==='cross-site')fail(403,'Cross-site writes are not allowed.');const reader=request.body?.getReader();if(!reader)fail(400,'A JSON body is required.');let size=0;const chunks=[];try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();fail(413,'Request exceeds 64 KB.');}chunks.push(value);}}finally{reader.releaseLock();}const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||Array.isArray(v)||typeof v!=='object')fail(400,'A JSON object is required.');return v;}catch(e){if(e instanceof HttpError)throw e;fail(400,'Invalid JSON.');}}
const requireRole=(role,allowed)=>{if(role!=='Administrator'&&!allowed.includes(role))fail(403,'Your assigned workspace role does not permit this action.');};
const statement=(db,sql,...values)=>db.prepare(sql).bind(...values);
const first=(db,sql,...values)=>statement(db,sql,...values).first();
const rows=async(db,sql,...values)=>(await statement(db,sql,...values).all()).results;
const event=(user,role,message,at=new Date().toISOString())=>({at,text:message,role,actor:user.email,actorId:user.id,verified:true});
const auditStatement=(db,user,role,action,details,incidentId=null)=>statement(db,'INSERT INTO audit (id,incident_id,actor_id,actor_email,role,action,details,at) VALUES (?,?,?,?,?,?,?,?)',crypto.randomUUID(),incidentId,user.id,user.email,role,action,details,new Date().toISOString());
const parseIncident=row=>({...JSON.parse(row.data),version:row.version});
async function incidentPage(db,cursor=null){
 const page=cursor?await rows(db,'SELECT id,observed_at,data,version FROM incidents WHERE observed_at<? OR (observed_at=? AND id<?) ORDER BY observed_at DESC,id DESC LIMIT 501',cursor.at,cursor.at,cursor.id):await rows(db,'SELECT id,observed_at,data,version FROM incidents ORDER BY observed_at DESC,id DESC LIMIT 501');
 const selected=page.slice(0,500),last=selected.at(-1);
 return {records:selected.map(parseIncident),nextCursor:page.length>500?{at:last.observed_at,id:last.id}:null};
}
export async function handleApi(request,env){
 try{
  const db=env.DB;if(!db)fail(503,'Shared storage is unavailable. No records were saved.');const url=new URL(request.url),path=url.pathname;
  if(path==='/api/health'&&request.method==='GET'){await first(db,'SELECT id FROM workspace LIMIT 1');return json({ok:true,storage:'D1'});}
  const user=identity(request);const owner=String(env.BOOTSTRAP_OWNER_EMAIL||'').toLowerCase().trim();
  if(!owner)fail(503,'Workspace owner configuration is missing. Contact the site owner.');
  const workspace=await first(db,'SELECT name,created_at AS createdAt FROM workspace WHERE id=?','primary');
  const member=await first(db,'SELECT email,name,role FROM members WHERE email=?',user.email);
  const role=member?.role??(!workspace&&user.email===owner?'Administrator':null);if(member?.name)user.name=member.name;
  if(path==='/api/state'&&request.method==='GET'){
   if(!role)return json({user,role:null,workspace:workspace?{name:workspace.name,createdAt:workspace.createdAt}:null,canSetup:false,batches:[],machines:[],records:[],total:0});
   if(!workspace)return json({user,role,workspace:null,canSetup:user.email===owner,batches:[],machines:[],records:[],total:0});
   const [catalog,machineList,page,count,people]=await Promise.all([rows(db,'SELECT * FROM batches ORDER BY id'),rows(db,'SELECT * FROM machines ORDER BY id'),incidentPage(db),first(db,'SELECT COUNT(*) AS total FROM incidents'),role==='Administrator'?rows(db,'SELECT email,name,role FROM members ORDER BY name'):Promise.resolve(undefined)]);
   return json({user,role,workspace,canSetup:false,batches:catalog.map(b=>({...b,alias:JSON.parse(b.aliases)})),machines:machineList,...page,total:count.total,members:people});
  }
  if(request.method==='POST'&&path==='/api/setup'){
   const input=await body(request);if(workspace)fail(409,'This workspace has already been configured.');if(user.email!==owner)fail(403,'Only the configured site owner can set up this workspace.');const name=text(input.name,'Unit name',120);const at=new Date().toISOString();
   try{await db.batch([statement(db,'INSERT INTO workspace (id,name,created_at) VALUES (?,?,?)','primary',name,at),statement(db,'INSERT INTO members (email,name,role,created_at) VALUES (?,?,?,?)',user.email,user.name,'Administrator',at),auditStatement(db,user,'Administrator','workspace.created',name)]);}catch(e){if(String(e).includes('UNIQUE'))fail(409,'Workspace setup was completed in another tab. Refresh to continue.');throw e;}
   return json({ok:true},201);
  }
  if(!workspace||!role)fail(403,'You do not have an assigned role in this workspace. Ask the administrator for access.');
  if(request.method==='GET'&&path==='/api/incidents'){
   const at=url.searchParams.get('beforeAt'),id=url.searchParams.get('beforeId');
   if((at===null)!==(id===null))fail(400,'Provide both older-history cursor fields.');
   if(at!==null&&(!/^\d{4}-\d{2}-\d{2}T/.test(at)||!Number.isFinite(Date.parse(at))||at.length>40||!id||id.length>100))fail(400,'Invalid older-history cursor. Refresh history.');
   return json(await incidentPage(db,at===null?null:{at,id}));
  }
  const readIncident=path.match(/^\/api\/incidents\/([^/]+)$/);
  if(request.method==='GET'&&readIncident){
   const row=await first(db,'SELECT data,version FROM incidents WHERE id=?',decodeURIComponent(readIncident[1]));
   if(!row)fail(404,'Incident not found.');return json({incident:parseIncident(row)});
  }
  if(request.method==='GET'&&path==='/api/export'){
   requireRole(role,['Production manager','Quality engineer']);const encoder=new TextEncoder();let begun=false,page=[],index=0,cursor=null,firstRecord=true;
   const stream=new ReadableStream({async pull(controller){try{if(!begun){begun=true;controller.enqueue(encoder.encode(JSON.stringify({schemaVersion:2,exportedAt:new Date().toISOString(),workspace}).slice(0,-1)+',"records":['));return;}
    if(index>=page.length){page=cursor?await rows(db,'SELECT id,observed_at,data,version FROM incidents WHERE observed_at<? OR (observed_at=? AND id<?) ORDER BY observed_at DESC,id DESC LIMIT 25',cursor.at,cursor.at,cursor.id):await rows(db,'SELECT id,observed_at,data,version FROM incidents ORDER BY observed_at DESC,id DESC LIMIT 25');index=0;if(!page.length){const catalog=await rows(db,'SELECT * FROM batches ORDER BY id'),machineList=await rows(db,'SELECT * FROM machines ORDER BY id');controller.enqueue(encoder.encode('],"batches":'+JSON.stringify(catalog)+',"machines":'+JSON.stringify(machineList)+'}'));controller.close();return;}}
    const row=page[index++];cursor={at:row.observed_at,id:row.id};controller.enqueue(encoder.encode((firstRecord?'':',')+JSON.stringify(parseIncident(row))));firstRecord=false;
   }catch(e){console.error(JSON.stringify({event:'export.failed'}));controller.error(e);}}});
   return new Response(stream,{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="batchmemory-export.json"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(request.method!=='POST')fail(405,'Unsupported method.');const input=await body(request);
  if(path==='/api/machines'){
   requireRole(role,['Production manager']);const id=integer(input.id,'Machine number',1,999999),name=text(input.name,'Machine name',120);try{await db.batch([statement(db,'INSERT INTO machines (id,name) VALUES (?,?)',id,name),auditStatement(db,user,role,'machine.created',JSON.stringify({id,name}))]);}catch(e){if(String(e).includes('UNIQUE'))fail(409,'That machine number is already registered.');throw e;}return json({ok:true},201);
  }
  if(path==='/api/batches'){
   requireRole(role,['Production manager']);const id=text(input.id,'Batch ID',64);if(!/^[\p{L}\p{N}][\p{L}\p{N}._/-]*$/u.test(id))fail(400,'Batch IDs may contain letters, numbers, dots, underscores, slashes, or hyphens.');const material=optional(input.material,'Fabric',120),code=optional(input.code,'Material code',80),supplier=optional(input.supplier,'Supplier',120);const alias=Array.isArray(input.alias)?[...new Set(input.alias.map(v=>text(v,'Alias',80)))]:[];if(alias.length>10)fail(400,'Use at most 10 aliases per batch.');try{await db.batch([statement(db,'INSERT INTO batches (id,material,code,supplier,aliases) VALUES (?,?,?,?,?)',id,material,code,supplier,JSON.stringify(alias)),auditStatement(db,user,role,'batch.created',id)]);}catch(e){if(String(e).includes('UNIQUE'))fail(409,'That batch ID is already registered.');throw e;}return json({ok:true},201);
  }
  if(path==='/api/members/remove'){
   requireRole(role,[]);const email=text(input.email,'Staff email',254).toLowerCase();if(email===owner)fail(400,'The workspace owner cannot be removed.');await db.batch([statement(db,'DELETE FROM members WHERE email=?',email),auditStatement(db,user,role,'member.revoked',email)]);return json({ok:true});
  }  if(path==='/api/members'){
   requireRole(role,[]);const email=text(input.email,'Staff email',254).toLowerCase(),name=text(input.name,'Staff name',120),assignedRole=text(input.role,'Role',40);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!roles.includes(assignedRole))fail(400,'Provide a valid staff email and supported role.');if(email===owner&&assignedRole!=='Administrator')fail(400,'The workspace owner must retain administrator access.');await db.batch([statement(db,'INSERT INTO members (email,name,role,created_at) VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name,role=excluded.role',email,name,assignedRole,new Date().toISOString()),auditStatement(db,user,role,'member.assigned',JSON.stringify({email,role:assignedRole}))]);return json({ok:true},201);
  }
  if(path==='/api/incidents'){
   requireRole(role,['Operator']);if(input.approval!==true)fail(400,'Explicit approval is required before saving.');const draft=input.draft;if(!draft||draft.stage!=='review')fail(400,'Confirm the critical values before saving.');const batch=text(draft.batch,'Batch',64);if(!await first(db,'SELECT id FROM batches WHERE id=?',batch))fail(400,'This batch is not registered. Select a known batch.');let machine=null;if(draft.machine!==null){machine=integer(draft.machine,'Machine number');if(!await first(db,'SELECT id FROM machines WHERE id=?',machine))fail(400,'This machine is not registered. Confirm a known machine or keep it unknown.');}
   const transcript=text(draft.transcript,'Observation',12000),supplierChange=bool(draft.supplierChange,'Supplier change'),interruption=bool(draft.interruption,'Interruption');const minutes=draft.minutes===null?null:integer(draft.minutes,'Interruption minutes',1,10080);if(minutes!==null&&interruption!==true)fail(400,'An interruption duration requires a reported interruption.');const observedAt=text(draft.observedAt,'Observation time',40);const date=new Date(observedAt);if(!/^\d{4}-\d{2}-\d{2}T/.test(observedAt)||!Number.isFinite(date.getTime())||date.getTime()>Date.now()+300000)fail(400,'Observation time is invalid or in the future.');const requestId=text(input.requestId,'Request ID',80);if(!/^[a-zA-Z0-9-]{16,80}$/.test(requestId))fail(400,'Invalid request ID.');
   const critical=JSON.stringify([batch,machine,supplierChange,interruption,minutes,date.toISOString(),transcript]);const matchesCritical=r=>JSON.stringify([r.batch,r.machine,r.supplierChange,r.interruption,r.minutes,r.observedAt,r.transcript])===critical;
   const prior=await first(db,'SELECT * FROM incidents WHERE request_id=?',requestId);if(prior){if(prior.actor_id!==user.id)fail(409,'Request ID already used.');if(!matchesCritical(parseIncident(prior)))fail(409,'This request already saved different confirmed values. Refresh history and start a new observation for corrections.');return json({incident:parseIncident(prior),total:(await first(db,'SELECT COUNT(*) AS total FROM incidents')).total,duplicate:true});}
   const id='BM-'+crypto.randomUUID(),at=new Date().toISOString();const captureAudit=Array.isArray(draft.audit)?draft.audit.slice(-32).map(a=>({at,text:'Capture history supplied by operator: '+text(a.text,'Capture note',2000),role,actor:user.email,actorId:user.id,verified:false})):[];const record={id,batch,machine,supplierChange,interruption,minutes,observedAt:date.toISOString(),transcript,demo:false,audit:[...captureAudit,event(user,role,'Critical values explicitly approved; observation saved.',at)],results:[],explanation:'',approved:false,fixes:''};
   await db.batch([statement(db,'INSERT OR IGNORE INTO incidents (id,request_id,actor_id,batch_id,observed_at,data,version,mutation_id) VALUES (?,?,?,?,?,?,?,?)',id,requestId,user.id,batch,record.observedAt,JSON.stringify(record),1,id),statement(db,'INSERT INTO audit (id,incident_id,actor_id,actor_email,role,action,details,at) SELECT ?,id,?,?,?,?,?,? FROM incidents WHERE id=?',crypto.randomUUID(),user.id,user.email,role,'incident.created',JSON.stringify({batch,machine,minutes}),at,id)]);
   const saved=await first(db,'SELECT * FROM incidents WHERE request_id=?',requestId);if(saved.actor_id!==user.id)fail(409,'Request ID conflict.');if(!matchesCritical(parseIncident(saved)))fail(409,'This request already saved different confirmed values. Refresh history before correcting.');return json({incident:parseIncident(saved),total:(await first(db,'SELECT COUNT(*) AS total FROM incidents')).total},201);
  }
  const edit=path.match(/^\/api\/incidents\/([^/]+)\/(result|explanation|approve)$/);
  if(edit){
   requireRole(role,['Quality engineer']);const id=decodeURIComponent(edit[1]),action=edit[2],row=await first(db,'SELECT * FROM incidents WHERE id=?',id);if(!row)fail(404,'Incident not found.');const expected=integer(input.version,'Record version');if(row.version!==expected)fail(409,'This incident changed in another session. Refresh the record before reviewing.');const record=parseIncident(row);const at=new Date().toISOString();
   if(action==='result'){const metric=text(input.metric,'Measurement',160),value=text(input.value,'Measured value and context',500);record.results.push({metric,value,at,actor:user.email,role});record.approved=false;record.audit.push(event(user,role,`Measured result added: ${metric}: ${value}; finding approval pending.`,at));}
   if(action==='explanation'){record.explanation=text(input.explanation,'Explanation',4000);record.fixes=optional(input.fixes,'Attempted fixes and outcomes',4000);record.approved=false;record.audit.push(event(user,role,'Explanation and attempted fixes saved; finding approval pending.',at));}
   if(action==='approve'){if(input.approval!==true)fail(400,'Explicit finding approval is required.');if(!record.results.length||!record.explanation.trim())fail(400,'Attach measured evidence and save an explanation before approval.');if(record.approved)fail(409,'This finding is already approved.');record.approved=true;record.audit.push(event(user,role,`Finding explicitly approved: ${record.explanation}`,at));}
   if(new TextEncoder().encode(JSON.stringify(record)).byteLength>131072)fail(413,'This incident reached its 128 KB evidence limit. Record a linked follow-up observation.');const mutation=crypto.randomUUID();delete record.version;const changed=await db.batch([statement(db,'UPDATE incidents SET data=?,version=version+1,mutation_id=? WHERE id=? AND version=?',JSON.stringify(record),mutation,id,expected),statement(db,'INSERT INTO audit (id,incident_id,actor_id,actor_email,role,action,details,at) SELECT ?,id,?,?,?,?,?,? FROM incidents WHERE id=? AND mutation_id=?',crypto.randomUUID(),user.id,user.email,role,'incident.'+action,action,at,id,mutation)]);if(!changed[0].meta.changes)fail(409,'A concurrent update was saved first. Refresh before reviewing.');return json({incident:parseIncident(await first(db,'SELECT * FROM incidents WHERE id=?',id))});
  }
  fail(404,'API route not found.');
 }catch(e){if(e instanceof HttpError)return json({error:e.message},e.status);console.error(JSON.stringify({event:'api.error',message:String(e).slice(0,300)}));return json({error:'The server could not complete this request. Nothing should be assumed saved. Retry or contact the administrator.'},500);}
}
