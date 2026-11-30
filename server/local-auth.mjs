import {randomBytes,scryptSync,timingSafeEqual,createHash} from 'node:crypto';

const digest=value=>createHash('sha256').update(value).digest('hex');
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// no-referrer makes ordinary form POSTs send Origin:null in browsers.
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
function page(setup,error=''){
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BatchMemory · ${setup?'Create administrator':'Sign in'}</title><style>*{box-sizing:border-box}body{font:16px/1.65 system-ui,sans-serif;margin:0;padding:32px 20px;color:#18181b;background:#fafafa}main{max-width:450px;margin:6vh auto;background:white;border:1px solid #ddd;border-radius:12px;padding:28px}h1{font-size:26px;margin:0 0 8px}p{color:#52525b}label{display:block;font-weight:600;margin-top:18px}input,button{font:inherit;width:100%;padding:12px;border-radius:7px;border:1px solid #bbb;margin-top:7px}button{background:#18181b;color:white;margin-top:25px;cursor:pointer;min-height:48px}.error{color:#991b1b;background:#fef2f2;padding:12px;border-radius:6px}small{display:block;color:#71717a;margin-top:18px}</style><main><h1>BatchMemory</h1><p>${setup?'Create your local administrator account. No production records are preloaded.':'Sign in to your local production workspace.'}</p>${error?'<p class="error" role="alert">'+escape(error)+'</p>':''}<form method="post" action="/auth/${setup?'setup':'login'}">${setup?'<label>Setup code<input name="code" required autocomplete="off" maxlength="100"></label><small>Find the setup code in the Docker startup logs. It changes after restart until setup is complete.</small><label>Your name<input name="name" required maxlength="120" autocomplete="name"></label>':''}<label>Email<input name="email" type="email" required maxlength="254" autocomplete="username"></label><label>Password<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="${setup?'new-password':'current-password'}"></label><button>${setup?'Create administrator':'Sign in'}</button></form><small>Local accounts belong to this Docker installation. Hosted ChatGPT sign-in is separate.</small></main></html>`;
}

export function createLocalAuth(db,{bootstrapCode=randomBytes(18).toString('hex'),clock=Date.now}={}){
 const sql=db.sqlite;
 sql.exec('CREATE TABLE IF NOT EXISTS docker_accounts (id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,salt TEXT NOT NULL,password_hash TEXT NOT NULL); CREATE TABLE IF NOT EXISTS docker_sessions (token_hash TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES docker_accounts(id),expires_at INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS docker_auth_config (key TEXT PRIMARY KEY,value TEXT NOT NULL)');
 const attempts=new Map();
 const ownerEmail=()=>sql.prepare("SELECT value FROM docker_auth_config WHERE key='owner_email'").get()?.value||'';
 const cookie=(token,request,age=28800)=>`batchmemory_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${new URL(request.url).protocol==='https:'?'; Secure':''}`;
 const redirect=(request,token='',age=28800)=>new Response(null,{status:303,headers:{...headers,Location:'/',...(token||age===0?{'Set-Cookie':cookie(token,request,age)}:{})}});
 function createAccount({email,name,password}){
  email=typeof email==='string'?email.trim().toLowerCase():'';name=typeof name==='string'?name.trim():'';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!name||name.length>120)throw Error('Enter a valid email and name.');
  if(typeof password!=='string'||password.length<12||password.length>128)throw Error('Use a password between 12 and 128 characters.');
  const id=randomBytes(16).toString('hex'),salt=randomBytes(24).toString('hex'),hash=scryptSync(password,salt,64).toString('hex');
  sql.prepare('INSERT INTO docker_accounts (id,email,name,salt,password_hash) VALUES (?,?,?,?,?)').run(id,email,name,salt,hash);return {id,email,name};
 }
 function session(user,request){
  sql.prepare('DELETE FROM docker_sessions WHERE expires_at<=?').run(clock());const token=randomBytes(32).toString('hex');
  sql.prepare('INSERT INTO docker_sessions (token_hash,account_id,expires_at) VALUES (?,?,?)').run(digest(token),user.id,clock()+28800000);return redirect(request,token);
 }
 function token(request){return (request.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('batchmemory_session='))?.slice(20)||'';}
 function user(request){const value=token(request);if(!/^[a-f0-9]{64}$/.test(value))return null;return sql.prepare('SELECT a.id,a.email,a.name FROM docker_accounts a JOIN docker_sessions s ON s.account_id=a.id WHERE s.token_hash=? AND s.expires_at>?').get(digest(value),clock())??null;}
 async function handle(request){
  const path=new URL(request.url).pathname;
  if(path==='/signin-with-chatgpt')return new Response(null,{status:303,headers:{...headers,Location:'/auth/login'}});
  if(!path.startsWith('/auth/'))return null;
  const setup=!ownerEmail(),html=(error='',status=200)=>new Response(page(setup,error),{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
  if(request.method==='GET'&&path==='/auth/login')return html();
  if(request.method!=='POST'||!['/auth/setup','/auth/login','/auth/logout'].includes(path))return new Response('Not found',{status:404,headers});
  if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('sec-fetch-site')==='cross-site')return html('Cross-origin sign-in is not allowed.',403);
  if(path==='/auth/logout'){sql.prepare('DELETE FROM docker_sessions WHERE token_hash=?').run(digest(token(request)));return redirect(request,'',0);}
  if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return html('Use the sign-in form.',415);
  const body=await request.text();if(Buffer.byteLength(body)>8192)return html('Sign-in form is too large.',413);
  // The origin is installation-wide; this bound protects password hashing resources.
  const key=new URL(request.url).origin,now=clock(),prior=attempts.get(key);const attempt=prior&&prior.until>now?prior:{count:0,until:now+60000};
  if(++attempt.count>20)return html('Too many attempts. Try again in one minute.',429);attempts.set(key,attempt);
  const data=Object.fromEntries(new URLSearchParams(body));
  if(path==='/auth/setup'){
   if(!setup)return html('Administrator setup has already been completed.',409);
   if(!equal(data.code||'',bootstrapCode))return html('The setup code is incorrect. Check the latest Docker startup logs.',403);
   sql.exec('BEGIN IMMEDIATE');try{const account=createAccount(data);sql.prepare("INSERT INTO docker_auth_config (key,value) VALUES ('owner_email',?)").run(account.email);sql.exec('COMMIT');return session(account,request);}catch(e){sql.exec('ROLLBACK');return html(String(e).includes('UNIQUE')?'Administrator setup has already been completed.':e.message,400);}
  }
  const account=sql.prepare('SELECT * FROM docker_accounts WHERE email=?').get((data.email||'').trim().toLowerCase());
  const password=data.password||'';if(password.length>128)return html('Email or password is incorrect.',401);
  const hash=scryptSync(password,account?.salt||'missing-account-salt',64).toString('hex');
  if(!account||!equal(hash,account.password_hash))return html('Email or password is incorrect.',401);
  return session(account,request);
 }
 return {ownerEmail,bootstrapRequired:()=>!ownerEmail(),bootstrapCode,createAccount,user,handle};
}
