import type {Draft,Incident,WorkspaceState} from './domain.ts';
export class ApiError extends Error {status:number;constructor(status:number,message:string){super(message);this.status=status;}}
export async function api<T>(path:string,body?:unknown):Promise<T>{
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),20000);
 try{const response=await fetch('/api'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:body===undefined?{}:{'Content-Type':'application/json','X-BatchMemory-Request':'1'},...(body===undefined?{}:{body:JSON.stringify(body)})});const type=response.headers.get('content-type')||'';if(!type.includes('application/json'))throw new ApiError(response.status===200?503:response.status,'The shared service is unavailable or your sign-in expired. No local fallback records are used.');const data=await response.json();if(!response.ok)throw new ApiError(response.status,data.error||'The request could not be completed.');return data as T;}catch(e){if(e instanceof ApiError)throw e;throw new ApiError(503,'The shared service could not be reached. Keep this page open; your unconfirmed input is preserved.');}finally{clearTimeout(timeout);}
}
export const fetchState=()=>api<WorkspaceState>('/state');
export const createObservation=(draft:Draft,requestId:string)=>api<{incident:Incident;total:number}>('/incidents',{draft,approval:true,requestId});
export const editIncident=(incident:Incident,action:'result'|'explanation'|'approve',values:Record<string,unknown>)=>api<{incident:Incident}>(`/incidents/${encodeURIComponent(incident.id)}/${action}`,{version:incident.version,...values});
export function archiveLegacyRecords(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>):number{
 const raw=storage.getItem('batchmemory-v1');if(!raw)return 0;
 try{const records=JSON.parse(raw);if(!Array.isArray(records))return 0;const keep=(r:{demo?:boolean;id?:string}|null)=>r&&r.demo!==true&&r.id!=='BM-1795690399273';const retained=records.filter(keep);if(retained.length){const prior=JSON.parse(storage.getItem('batchmemory-legacy-unverified')||'[]');if(!Array.isArray(prior))return 0;const merged=[...new Map([...prior.filter(keep),...retained].map(r=>[JSON.stringify(r),r])).values()];storage.setItem('batchmemory-legacy-unverified',JSON.stringify(merged));}storage.removeItem('batchmemory-v1');return retained.length;}catch{return 0;}
}
