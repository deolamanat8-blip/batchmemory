import type {Incident} from './domain.ts';
export type Period='all'|'7'|'30';
const indiaDay=(date:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export function periodRecords(records:Incident[],period:Period,now=new Date()):Incident[]{
  if(period==='all')return records;
  const days=Number(period);const start=new Date(indiaDay(now)+'T12:00:00+05:30');start.setUTCDate(start.getUTCDate()-days+1);
  const first=indiaDay(start),last=indiaDay(now);
  return records.filter(r=>{const day=indiaDay(new Date(r.observedAt));return day>=first&&day<=last;});
}
export function dashboardSummary(records:Incident[]){return {total:records.length,pending:records.filter(r=>!r.approved).length,approved:records.filter(r=>r.approved).length,results:records.reduce((n,r)=>n+r.results.length,0),withResults:records.filter(r=>r.results.length>0).length,knownStopMinutes:records.reduce((n,r)=>n+(r.interruption&&r.minutes!==null?r.minutes:0),0),unknownStops:records.filter(r=>r.interruption&&r.minutes===null).length};}
export function dailyActivity(records:Incident[],now=new Date()){
  const last=indiaDay(now);const reference=new Date(last+'T12:00:00+05:30');
  return Array.from({length:7},(_,i)=>{const date=new Date(reference);date.setUTCDate(date.getUTCDate()-6+i);const key=indiaDay(date);const items=records.filter(r=>indiaDay(new Date(r.observedAt))===key);return {key,label:date.toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'}),total:items.length,approved:items.filter(r=>r.approved).length,pending:items.filter(r=>!r.approved).length};});
}
