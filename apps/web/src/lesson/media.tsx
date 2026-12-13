'use client';
import {useEffect,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {deliveredMediaListSchema} from '../../../../packages/activity-schemas/src/media-delivery';
import type {DeliveredMedia} from '../../../../packages/activity-schemas/src/media-delivery';
import {activeAudioTurn} from '../../../../packages/lesson-engine/src/audio';

const path=(runId:string,itemId:string,a:DeliveredMedia)=>`/api/v1/lesson-runs/${runId}/media/${a.asset_id}/${a.asset_version}?item_id=${itemId}`;
const transcriptAvailable=(a:DeliveredMedia)=>Boolean(a.transcript||a.turns?.some(turn=>turn.text));
const speakerLabel=(speaker?:string)=>speaker?.replace(/^SPEAKER_(\d+)$/u,'Мовець $1');
const unavailableMessage=(a:DeliveredMedia)=>transcriptAvailable(a)
 ?'Запис тимчасово недоступний. Текст залишається доступним.'
 :'Запис тимчасово недоступний. Спробуйте ще раз.';
function AudioPlayer({asset,slow,avatars,runId,itemId,onPlay,onTranscript}:{asset:DeliveredMedia;slow:DeliveredMedia|undefined;avatars:DeliveredMedia[];runId:string;itemId:string;onPlay:(audio:HTMLAudioElement)=>void;onTranscript:()=>void}) {
 const audio=useRef<HTMLAudioElement|null>(null),[rate,setRate]=useState(1),[position,setPosition]=useState(0),[playing,setPlaying]=useState(false),[message,setMessage]=useState('');
 const selected=rate===1||!slow?asset:slow,turns=selected.turns??[],active=activeAudioTurn(turns,position);
 const playRequest=useRef(0);
 useEffect(()=>{const a=audio.current;return()=>{playRequest.current++;a?.pause();};},[]);
 async function play(speed:number){
  const a=audio.current;if(!a)return;setMessage('');
  if(speed!==1&&!slow&&!('preservesPitch' in a)){setMessage('Повільне відтворення недоступне. Скористайтеся звичайним записом.');return;}
  const request=++playRequest.current;
  const target=speed===1||!slow?asset:slow,newSource=path(runId,itemId,target);
  const changed=a.getAttribute('src')!==newSource;
  flushSync(()=>setRate(speed));
  if(changed||a.error){setPosition(0);a.load();}
  a.playbackRate=speed!==1&&!slow?0.75:1;a.preservesPitch=true;onPlay(a);
  try{await a.play();}catch(error){
   // A pause or a newer play request can cancel the old promise without a media failure.
   if(request!==playRequest.current||(error instanceof DOMException&&error.name==='AbortError'))return;
   setPlaying(false);setMessage(unavailableMessage(target));
  }
 }
 return <section className="media-audio" aria-label={`Запис · ${asset.scope.variety}`}>
  <p>{asset.scope.variety} · {active===null?'Аудіозапис':speakerLabel(turns[active]?.speaker)}</p>
  <div className="dialogue-speakers" aria-label="Співрозмовники">{[...new Map(turns.filter(t=>t.character_id).map(t=>[t.character_id,t])).values()].map(turn=>{
   const avatar=avatars.find(a=>a.character_id===turn.character_id&&a.character_version_code===turn.character_version_code);
   return <figure key={turn.character_id} data-character-id={turn.character_id} aria-current={active!==null&&turns[active]?.character_id===turn.character_id?'true':undefined}>
    {avatar&&<img src={path(runId,itemId,avatar)} alt={avatar.alt_text} width="64" height="64"/>}<figcaption>{turn.speaker}</figcaption>
   </figure>;
  })}</div>
  <audio ref={audio} src={path(runId,itemId,selected)} preload="none" onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)}
    onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>{setPlaying(false);setPosition(0);}}
    onError={()=>{setPlaying(false);setMessage(unavailableMessage(selected));}}/>
  <button type="button" onClick={()=>void play(1)}>Відтворити</button>
  <button type="button" aria-pressed={rate!==1} onClick={()=>void play(0.75)}>Повільно</button>
  <button type="button" disabled={!playing} onClick={()=>audio.current?.pause()}>Пауза</button>
  <button type="button" onClick={()=>{if(audio.current){audio.current.currentTime=0;setPosition(0);}void play(rate);}}>Ще раз</button>
  {message&&<p role="status">{message}</p>}
  {transcriptAvailable(selected)&&<details onToggle={e=>{if(e.currentTarget.open)onTranscript();}}><summary>Текст запису</summary>
   {turns.length?<ol>{turns.map((turn,index)=><li key={turn.turn_id} aria-current={active===index?'true':undefined} className={active===index?'active-speaker':''}><strong>{turn.speaker}: </strong><span lang={selected.scope.variety}>{turn.text}</span></li>)}</ol>:<p lang={selected.scope.variety}>{selected.transcript}</p>}
  </details>}
 </section>;
}
export function MediaPanel({runId,itemId,hasMedia,onTranscript,variety}:{runId:string;itemId:string;hasMedia:boolean;onTranscript:()=>void;variety:'en-GB'|'en-US'|'cs-CZ'}){
 const [assets,setAssets]=useState<DeliveredMedia[]|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0),container=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{if(!hasMedia)return;const abort=new AbortController();setAssets(null);setError(false);
  void fetch(`/api/v1/lesson-runs/${runId}/media?item_id=${itemId}`,{credentials:'include',signal:abort.signal}).then(async r=>{if(!r.ok)throw new Error();const data=deliveredMediaListSchema.parse(await r.json());if(!abort.signal.aborted)setAssets(data);}).catch(()=>{if(!abort.signal.aborted)setError(true);});return()=>abort.abort();
 },[runId,itemId,hasMedia,retry]);
 if(!hasMedia)return null;
 return <div ref={container} className="lesson-media" lang="uk">
  {variety==='en-US'&&assets?.some(a=>a.kind==='audio'&&a.scope.variety==='en-GB')&&
   <p className="recording-note">У цій вправі звучить британська англійська.</p>}
  {error?<p role="status">Не вдалося завантажити медіа. <button type="button" onClick={()=>setRetry(retry+1)}>Повторити завантаження</button></p>:assets===null?<p role="status">Завантаження медіа…</p>:null}
  {assets?.filter(a=>a.kind!=='audio'&&!(a.kind==='avatar'&&assets.some(s=>s.turns?.some(t=>t.character_id===a.character_id)))).map(a=><img key={`${a.asset_id}:${a.asset_version}`} src={path(runId,itemId,a)} alt={a.decorative?'':a.alt_text} loading="lazy" onError={e=>{e.currentTarget.hidden=true;setError(true);}}/>)}
  {assets?.filter(a=>a.kind==='audio'&&a.speed==='normal').map(a=><AudioPlayer key={`${a.asset_id}:${a.asset_version}`} asset={a} slow={assets.find(s=>s.speed==='slow'&&s.normal_asset_id===a.asset_id&&s.normal_asset_version===a.asset_version)} avatars={assets.filter(a=>a.kind==='avatar')} runId={runId} itemId={itemId}
   onPlay={current=>container.current?.querySelectorAll('audio').forEach(other=>{if(other!==current)other.pause();})} onTranscript={onTranscript}/>)}
 </div>;
}
