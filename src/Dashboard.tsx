import {Check, ClipboardCheck, Clock, FileText, Mic, Search, Settings2, ShieldCheck} from 'lucide-react';
import {Button} from './components/ui/button';
import type {Incident, Role, Batch, Machine} from './domain.ts';

type Props={batches:Batch[];machines:Machine[];records:Incident[];role:Role;onCapture:()=>void;onHistory:(query?:string)=>void;onQuality:()=>void;onSettings:()=>void;onOpen:(r:Incident)=>void};
const date=(s:string)=>new Date(s).toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'});

export function Dashboard({records,role,batches,machines,onCapture,onHistory,onQuality,onSettings,onOpen}:Props){
 const canManage=role==='Administrator'||role==='Production manager';
 const canCapture=role==='Operator'||role==='Administrator';
 const canReview=role==='Quality engineer'||role==='Administrator';
 const pending=records.filter(r=>!r.approved);
 const needsSetup=canManage&&(!batches.length||!machines.length);
 const needsBatch=!batches.length;
 const primary=needsSetup
  ?{title:'Get ready to record',description:'Register your actual machines and batches. Then your team can start recording observations.',label:'Set up machines & batches',icon:Settings2,action:onSettings}
  :canCapture&&!needsBatch
  ?{title:'What happened on the floor?',description:'Speak or type an observation. Check the details before you save.',label:'Record an observation',icon:Mic,action:onCapture}
  :role==='Quality engineer'
  ?{title:pending.length?'Observations need your review':'Ready for quality review',description:pending.length?`${pending.length} ${pending.length===1?'observation is':'observations are'} awaiting review. Add measurements, then approve the finding separately.`:'When operators save observations, open them here to add measurements and review findings.',label:'Review observations',icon:ClipboardCheck,action:onQuality}
  :{title:needsBatch?'Your workspace is getting ready':'Find what happened before',description:needsBatch?'Ask your administrator or production manager to register the real batches before recording.':'Search previous batches, reported changes, and reviewed findings.',label:'Find past incidents',icon:Search,action:()=>onHistory()};
 const PrimaryIcon=primary.icon;
 const recent=[...records].sort((a,b)=>b.observedAt.localeCompare(a.observedAt)).slice(0,3);
 return <div className="simple-home">
  <div className="home-heading"><h1>Home</h1><p>{role==='Quality engineer'?'Add evidence. Review findings.':role==='Production manager'?'Find the records your team needs.':'Your production memory, one observation at a time.'}</p></div>
  <section className="home-primary" aria-labelledby="home-next-step">
   <span className="home-task-icon"><PrimaryIcon size={28}/></span>
   <div><h2 id="home-next-step">{primary.title}</h2><p>{primary.description}</p><Button className="home-main-button" onClick={primary.action}><PrimaryIcon size={20}/>{primary.label}</Button></div>
  </section>
  {needsSetup&&<section className="home-checklist" aria-label="Workspace setup progress"><h2>Before your first observation</h2><ul>
   <li><span className={machines.length?'setup-done':''}>{machines.length?<Check size={16}/>:<span/>}</span><div><strong>Register your machines</strong><p>{machines.length?`${machines.length} registered`:'Use the machine numbers your operators know.'}</p></div></li>
   <li><span className={batches.length?'setup-done':''}>{batches.length?<Check size={16}/>:<span/>}</span><div><strong>Add your batch IDs</strong><p>{batches.length?`${batches.length} registered`:'Only registered batches can be saved.'}</p></div></li>
  </ul></section>}
  <div className="home-shortcuts">
   {primary.icon!==Search&&<button onClick={()=>onHistory()}><Search size={19}/><span>Find past incidents</span></button>}
   {canReview&&primary.icon!==ClipboardCheck&&<button onClick={onQuality}><ClipboardCheck size={19}/><span>Review quality</span>{pending.length>0&&<span className="home-review-count">{pending.length} waiting</span>}</button>}
  </div>
  <section className="home-recent" aria-labelledby="home-recent-title"><div className="home-section-heading"><h2 id="home-recent-title">Recent observations</h2>{records.length>0&&<button className="text-button" onClick={()=>onHistory()}>View all</button>}</div>
   {recent.length?<ul className="home-records">{recent.map(r=><li key={r.id}><button onClick={()=>onOpen(r)} aria-label={`Open observation for batch ${r.batch}`}><div className="home-record-content"><strong>Batch {r.batch}<span> · {r.machine===null?'Machine unknown':`Machine ${r.machine}`}</span></strong><p>{r.transcript}</p><small>{date(r.observedAt)}</small></div><span className={'home-record-status '+(r.approved?'is-approved':'')}>{r.approved?<ShieldCheck size={15}/>:<Clock size={15}/>} {r.approved?'Approved finding':'Awaiting review'}</span></button></li>)}</ul>:<div className="home-empty"><FileText size={25}/><div><h3>No observations yet</h3><p>{canCapture&&!needsBatch?'Your saved observations will appear here.':needsSetup?'Complete setup to start building your production history.':'Saved observations from your team will appear here.'}</p></div></div>}
  </section>
 </div>;
}
