export type ReplyLanguage = 'Hinglish' | 'हिन्दी' | 'English';
export interface Voice { voiceURI:string; name:string; lang:string; localService:boolean }
export function matchingVoices<T extends Voice>(voices:T[],language:ReplyLanguage):T[] {
  const prefix=language==='English'?'en':'hi';
  return voices.filter(v=>v.lang.toLowerCase().replace('_','-').split('-')[0]===prefix)
    .sort((a,b)=>Number(b.lang.toLowerCase()===`${prefix}-in`)-Number(a.lang.toLowerCase()===`${prefix}-in`) || Number(b.localService)-Number(a.localService));
}
export function chooseVoice<T extends Voice>(voices:T[],language:ReplyLanguage,preferred=''):T|undefined {
  const matches=matchingVoices(voices,language);
  return matches.find(v=>v.voiceURI===preferred)??matches[0];
}
const digitWords=['शून्य','एक','दो','तीन','चार','पाँच','छह','सात','आठ','नौ'];
/** Convert our fixed Hinglish prompts to pronunciation text; source transcripts stay unchanged. */
export function spokenText(text:string,language:ReplyLanguage):string {
  if(language==='English')return text;
  const fixed:Record<string,string>={
    'Batch number boliye.':'बैच नंबर बोलिए।',
    'Is batch mein kya alag hua?':'इस बैच में क्या अलग हुआ?',
    'Sirf machine number boliye.':'सिर्फ मशीन नंबर बोलिए।',
    'Machine kitni der band thi?':'मशीन कितनी देर बंद थी?',
    'Observation save ho gaya.':'ऑब्ज़र्वेशन सेव हो गया।',
    'Kya dhoondhna hai?':'क्या ढूंढना है?',
    'Iske liye enough verified history nahi hai.':'इसके लिए पर्याप्त सत्यापित इतिहास नहीं है।',
  };
  let result=fixed[text]??text;
  const confirmation=text.match(/^Batch (\d+), sahi hai\?$/);
  if(confirmation)result=`बैच ${confirmation[1]}, सही है?`;
  const recap=text.match(/^Batch (\d+), machine (\d+|unknown), supplier change (reported|nahi|unknown), interruption (.+)\. Save karoon\?$/);
  if(recap){const [,batch,machine,supplier,interruption]=recap;result=`बैच ${batch}। मशीन ${machine==='unknown'?'अज्ञात':machine}। सप्लायर बदलाव ${supplier==='reported'?'बताया गया':supplier==='nahi'?'नहीं':'अज्ञात'}। रुकावट ${interruption==='unknown'?'अज्ञात':interruption==='nahi'?'नहीं':interruption.replace('unknown','अज्ञात').replace('minutes','मिनट')}। सेव करूँ?`;}
  if(text.startsWith('Awaaz saaf nahi aayi.'))result=text.includes('machine number')?'आवाज़ साफ नहीं आई। सिर्फ मशीन नंबर दोबारा बोलिए।':'आवाज़ साफ नहीं आई। दोबारा बोलिए या टाइप कीजिए।';
  // Speak identifiers digit-by-digit, avoiding an unclear three-digit compound number.
  return result.replace(/बैच\s+(\d+)/g,(_,id:string)=>`बैच ${id.split('').map(d=>digitWords[Number(d)]).join(' ')}`);
}

export interface RecognitionLike {
  lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;processLocally?:boolean;
  onstart:(()=>void)|null;onresult:((event:any)=>void)|null;onerror:((event:{error:string})=>void)|null;onend:(()=>void)|null;
  start():void;stop():void;abort():void;
}
export const serviceFailure=(code:string)=>['network','service-not-allowed','service-timeout'].includes(code);
export function recognitionMessage(code:string):string {
  switch(code){
    case 'network':return 'The browser speech service could not connect. This is not a batch error. If you are inside Codex, copy this page link into Chrome or Edge. Your confirmed details are preserved.';
    case 'service-not-allowed':return 'This browser does not allow its speech recognition service. Try this link in Chrome or Edge, or use on-device recognition if available.';
    case 'service-timeout':return 'The speech service did not start. Check the browser microphone prompt. If you are inside Codex, try the link in Chrome or Edge.';
    case 'not-allowed':return 'Microphone access was denied. Allow this site to use your microphone in browser settings. You can still type.';
    case 'audio-capture':return 'The microphone could not capture audio. Check your input device, or run the microphone recording test.';
    case 'language-not-supported':return 'This speech service does not support the selected input language. Change Input language or use typed input.';
    case 'no-speech':return 'No clear speech was detected. Say a short answer again, or type below.';
    default:return 'Speech recognition failed. Your confirmed fields are preserved. Type below or check Voice settings.';
  }
}
/** One session owns its callbacks. A terminal error cannot be replaced by onend. */
export class RecognitionSession {
  recognition:RecognitionLike;
  callbacks:{onListening:(v:boolean)=>void;onText:(v:string)=>void;onFailure:(code:string)=>void;onEnd:()=>void};
  finished=false;last='';started=false;startTimer:ReturnType<typeof setTimeout>|undefined;limitTimer:ReturnType<typeof setTimeout>|undefined;
  constructor(recognition:RecognitionLike,callbacks:RecognitionSession['callbacks']){this.recognition=recognition;this.callbacks=callbacks;}
  start(timeout=8000,limit=20000){
    const r=this.recognition;
    r.onstart=()=>{if(this.finished)return;this.started=true;clearTimeout(this.startTimer);this.callbacks.onListening(true);this.limitTimer=setTimeout(()=>this.stop(),limit);};
    r.onresult=event=>{if(this.finished)return;this.last=Array.from(event.results as any[]).map(x=>x[0]?.transcript??'').join(' ').trim();this.callbacks.onText(this.last);};
    r.onerror=event=>{if(this.finished)return;this.finish();this.callbacks.onFailure(event.error);try{r.abort();}catch{}};
    r.onend=()=>{if(this.finished)return;const empty=!this.last;this.finish();if(empty)this.callbacks.onFailure('no-speech');};
    this.startTimer=setTimeout(()=>{if(this.finished)return;this.finish();this.callbacks.onFailure('service-timeout');try{r.abort();}catch{}},timeout);
    try{r.start();}catch(e){this.finish();this.callbacks.onFailure((e as Error).name==='NotAllowedError'?'not-allowed':'service-not-allowed');}
  }
  finish(){if(this.finished)return;this.finished=true;clearTimeout(this.startTimer);clearTimeout(this.limitTimer);this.callbacks.onListening(false);this.callbacks.onEnd();}
  stop(cancel=false){if(this.finished)return;this.finish();try{cancel?this.recognition.abort():this.recognition.stop();}catch{}}
}

export async function useLocalRecognition(Ctor:any,language:string,mode:'auto'|'browser'|'local'):Promise<boolean> {
  if(mode==='browser')return false;
  if(typeof Ctor.available!=='function'){if(mode==='local')throw new Error('On-device recognition is unavailable in this browser. Choose Browser service, or open this site in a supported browser.');return false;}
  let timeout:ReturnType<typeof setTimeout>|undefined;
  try{
    const state=await Promise.race([Ctor.available({langs:[language],processLocally:true}),new Promise<string>(resolve=>{timeout=setTimeout(()=>resolve('unavailable'),1500);})]);
    if(state==='available')return true;
    if(mode==='local')throw new Error('No installed on-device speech pack for this input language. Install it in a supported browser, or choose Browser service.');
    return false;
  }catch(error){if(mode==='local')throw error;return false;}finally{clearTimeout(timeout);}
}

export async function waitForVoices(synth:SpeechSynthesis,timeout=1500):Promise<SpeechSynthesisVoice[]> {
  const existing=synth.getVoices();if(existing.length)return existing;
  return new Promise(resolve=>{const done=()=>{clearTimeout(timer);synth.removeEventListener('voiceschanged',changed);resolve(synth.getVoices());};const changed=()=>{if(synth.getVoices().length)done();};const timer=setTimeout(done,timeout);synth.addEventListener('voiceschanged',changed);changed();});
}
