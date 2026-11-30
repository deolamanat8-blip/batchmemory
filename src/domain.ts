export type Role = 'Operator' | 'Production manager' | 'Quality engineer' | 'Administrator';
export interface Batch {id:string;material:string;code:string;supplier:string;alias:string[]}
export interface Machine {id:number;name:string}
export interface User {id:string;email:string;name:string}
export interface Workspace {name:string;createdAt:string}
export interface IncidentCursor {at:string;id:string}
export interface WorkspaceState {user:User;role:Role|null;workspace:Workspace|null;canSetup:boolean;authMode?:'local';batches:Batch[];machines:Machine[];records:Incident[];total:number;nextCursor?:IncidentCursor|null;members?:{email:string;name:string;role:Role}[]}
export type Stage = 'idle' | 'batch' | 'confirmBatch' | 'observation' | 'machine' | 'duration' | 'review' | 'saved';
export interface Audit { at: string; text: string; role: Role; actor?:string; actorId?:string; verified?:boolean }
export interface Result { metric: string; value: string; at: string; actor?:string; role?:Role }
export interface Incident { id: string; version?:number; batch: string; machine: number | null; supplierChange: boolean | null; interruption: boolean | null; minutes: number | null; observedAt: string; transcript: string; demo: boolean; audit: Audit[]; results: Result[]; explanation: string; approved: boolean; fixes: string; }
export interface Draft { stage: Stage; batch: string | null; machine: number | null; supplierChange: boolean | null; interruption: boolean | null; minutes: number | null; observedAt: string; transcript: string; audit: Audit[] }
export const emptyDraft = (): Draft => ({stage:'idle',batch:null,machine:null,supplierChange:null,interruption:null,minutes:null,observedAt:new Date().toISOString(),transcript:'',audit:[]});
const words: Record<string,number> = {'zero':0,'one':1,'ek':1,'एक':1,'two':2,'do':2,'दो':2,'three':3,'teen':3,'तीन':3,'four':4,'chaar':4,'char':4,'चार':4,'five':5,'paanch':5,'पांच':5,'पाँच':5,'six':6,'chhe':6,'छह':6,'seven':7,'saat':7,'सात':7,'eight':8,'aath':8,'आठ':8,'nine':9,'nau':9,'नौ':9,'ten':10,'das':10,'दस':10,'fifteen':15,'pandrah':15,'पंद्रह':15,'पन्द्रह':15,'twenty':20,'bees':20,'बीस':20,'thirty':30,'tees':30,'तीस':30,'fifty':50,'pachaas':50,'pachas':50,'पचास':50,'sixty':60,'साठ':60};
export function normalize(t:string) { return t.toLowerCase().replace(/[०-९]/g,c=>String(c.charCodeAt(0)-2406)).replace(/[.,!?।]/g,' ').replace(/\s+/g,' ').trim(); }
export function numbers(t:string):number[] { return normalize(t).split(' ').flatMap(w=>/^\d+$/.test(w)?[Number(w)]:words[w]!==undefined?[words[w]]:[]); }
export function resolveBatch(t:string,batches:Batch[]=[]):string[] {const n=normalize(t).replace(/^(batch|बैच)\s+/,'');const exact=batches.filter(b=>normalize(b.id)===n||b.alias.some(a=>normalize(a)===n));if(exact.length)return exact.map(b=>b.id);const ns=numbers(n);const id=ns.length>1&&ns.every(x=>x<10)?ns.join(''):ns.length===1?String(ns[0]):'';return batches.filter(b=>b.id===id).map(b=>b.id);}
const numberText=(t:string)=>t.toLowerCase().replace(/[०-९]/g,c=>String(c.charCodeAt(0)-2406)).replace(/([a-z])-([a-z])/g,'$1 $2');
const tens:Record<string,number>={twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
function spokenInteger(t:string):number|null {
 const parts=numberText(t).trim().split(/\s+/);if(parts.length===1){if(/^\d+$/.test(parts[0]))return Number(parts[0]);return words[parts[0]]??tens[parts[0]]??null;}
 if(parts.length===2&&tens[parts[0]]&&words[parts[1]]>0&&words[parts[1]]<10)return tens[parts[0]]+words[parts[1]];
 return null;
}
/** Only explicit whole-number durations are accepted. Never borrow an identifier. */
export function parseDuration(t:string,allowBare=false):number|null {
 const raw=numberText(t);if(/(?:\b(?:or|ya|to|minus|negative|between)\b|या|से|माइनस)|(?:^|\s)-\s*\d|\d[.,]\d/.test(raw))return null;
 const units=[...raw.matchAll(/\b(minutes?|mins?|hours?|hrs?|ghante|ghanta)\b|मिनट|घंटे|घंटा|घण्टे/g)];
 if(!units.length){const value=allowBare?spokenInteger(raw):null;return value!==null&&value>0&&value<=10080?value:null;}
 let total=0;const seen=new Set<string>();
 for(const unit of units){const tokens=raw.slice(0,unit.index).trim().split(/\s+/);const last=tokens.at(-1)||'',previous=tokens.at(-2)||'';
  const value=tens[previous]?spokenInteger(previous+' '+last):spokenInteger(last);
  const kind=/hour|hr|ghant|घं|घण/.test(unit[0])?'hour':'minute';
  if(value===null||value<=0||seen.has(kind)||/(?:machine|मशीन)$/.test(previous))return null;
  seen.add(kind);total+=value*(kind==='hour'?60:1);
 }
 return total>0&&total<=10080?total:null;
}
export function extract(t:string,machines:number[]=[]) {
 const n=normalize(t),raw=numberText(t);const ids=[...raw.matchAll(/(?:machine|मशीन)\s+(?:(?:number|no\.?|नंबर)\s+)?([^\s,!?।]+)/g)].map(m=>spokenInteger(m[1]));
 const ambiguous=/(?:machine|मशीन)\s+\S+\s+(?:or|ya|या)\s+\S+/.test(n);
 const m=ids.length&&ids.every(x=>x===ids[0])?ids[0]:null;
 const stopped=/(ruk|ruki|stopp?|interrupt|रुक|बंद|band)/.test(n);
 const noStop=/(no (?:stop|interruption)|without a stop|(?:did|does|was|is) not (?:stop|stopp|interrupt)|not (?:stop|stopp)|nahi ruki|nahi ruk|(?:band|ruki|ruk) nahi|नहीं रुकी|नहीं रुक|(?:बंद|रुकी) नहीं)/.test(n);
 const supplier=/(supplier|सप्लायर)/.test(n),noChange=/(unchanged|no change|nahi badla|नहीं बदला)/.test(n);
 const interruption=noStop?false:stopped?true:null;
 return {machine:!ambiguous&&m!==null&&machines.includes(m)?m:null,supplierChange:supplier?(noChange?false:/(badl|chang|बदल)/.test(n)?true:null):null,interruption,minutes:interruption===true?parseDuration(t):null};
}
export const audit = (text:string,role:Role='Operator'):Audit=>({at:new Date().toISOString(),text,role});
export const approvedSpeech = (t:string) => /^(yes|yes save|yes save it|save|save it|save karo|haan|haan save karo|haan save karoon|हाँ|हां|हाँ सेव करो|हां सेव करो|जी हाँ|हां सहेजें)$/.test(normalize(t));
export function correct(d:Draft,t:string,catalog:{batches:Batch[];machines:number[]}={batches:[],machines:[]}):Draft {
 const n=normalize(t),ns=numbers(n),value=ns.at(-1);let patch:Partial<Draft>={};
 const negation=/nahi|नहीं|नही|not/.test(n);const numberClear=ns.length===1||(ns.length===2&&negation);
 if(/batch|बैच/.test(n)){const ids=resolveBatch(t,catalog.batches);if(ids.length===1)patch={batch:ids[0],stage:'confirmBatch'};}
 else if(/machine|मशीन/.test(n)){if(numberClear&&value&&catalog.machines.includes(value)&&!/-\s*\d|\d[.,]\d/.test(numberText(t)))patch={machine:value};}
 else if(/minute|minut|मिनट|duration|der|hour|ghant|घंट/.test(n)){const minutes=parseDuration(t);if(minutes!==null)patch={minutes,interruption:true};}
 else if(/supplier|सप्लायर/.test(n)&&/(no change|unchanged|nahi badla|नहीं बदला)/.test(n))patch={supplierChange:false};
 if(!Object.keys(patch).length)return d;
 return {...d,...patch,audit:[...d.audit,audit(`Correction: ${t}`)]};
}
export function saveDraft(d:Draft,approval:boolean):Incident|null {if(!approval||d.stage!=='review'||!d.batch)return null;return {...d,id:`BM-${Date.now()}`,batch:d.batch,demo:false,results:[],explanation:'',approved:false,fixes:'',audit:[...d.audit,audit('Explicit save approval; observation saved.')]};}
export function searchIncidents(records:Incident[],query:string,context?:Pick<Draft,'machine'|'supplierChange'|'interruption'>) {const n=normalize(query);const similar=/(aisa|similar|पहले|ऐसा|before)/.test(n); const q=extract(query,records.flatMap(r=>r.machine===null?[]:[r.machine])); const m=q.machine??(similar?context?.machine:null);const supplier=q.supplierChange??(similar?context?.supplierChange:null);const interrupted=q.interruption??(similar?context?.interruption:null);const term=n.replace(/batch|बैच/g,'').trim(); return records.flatMap(r=>{const reasons:string[]=[];if(m!==null&&m!==undefined&&r.machine===m)reasons.push(`Same machine · ${m}`);if(supplier===true&&r.supplierChange===true)reasons.push('Supplier change reported');if(interrupted===true&&r.interruption===true)reasons.push('Interruption reported');if(!similar&&term&&(normalize(`${r.batch} ${r.transcript} ${r.explanation} ${r.fixes} ${r.results.map(x=>x.metric+' '+x.value).join(' ')}`).includes(term)))reasons.push('Text or batch matches');return reasons.length?[{incident:r,reasons}]:[];}).sort((a,b)=>b.reasons.length-a.reasons.length); }
