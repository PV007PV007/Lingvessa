'use client';
import {useEffect,useImperativeHandle,useRef,useState,type Ref} from 'react';
import {flushSync} from 'react-dom';
import {deliveredMediaListSchema} from '../../../../packages/activity-schemas/src/media-delivery';
import type {DeliveredMedia} from '../../../../packages/activity-schemas/src/media-delivery';
import {activeAudioTurn} from '../../../../packages/lesson-engine/src/audio';

const path=(runId:string,itemId:string,a:DeliveredMedia)=>`/api/v1/lesson-runs/${runId}/media/${a.asset_id}/${a.asset_version}?item_id=${itemId}`;
const transcriptAvailable=(a:DeliveredMedia)=>Boolean(a.transcript||a.turns?.some(turn=>turn.text));
const speakerLabel=(speaker?:string)=>!speaker||/^[FM]\d+$/u.test(speaker)?'Аудіозапис':speaker.replace(/^SPEAKER_(\d+)$/u,'Мовець $1');
const unavailableMessage=(a:DeliveredMedia)=>transcriptAvailable(a)
 ?'Запис тимчасово недоступний. Текст залишається доступним.'
 :'Запис тимчасово недоступний. Спробуйте ще раз.';
type ClipControl={start:(speed:number)=>void};
function AudioPlayer({asset,slow,avatars,runId,itemId,onPlay,onTranscript,controls,onFinish,onCancel,number}:{
 asset:DeliveredMedia;slow:DeliveredMedia|undefined;avatars:DeliveredMedia[];runId:string;itemId:string;
 onPlay:(audio:HTMLAudioElement)=>void;onTranscript:()=>void;controls:Ref<ClipControl>;
 onFinish:(ok:boolean)=>void;onCancel:()=>void;number:string;
}) {
 const audio=useRef<HTMLAudioElement|null>(null),[rate,setRate]=useState(1),[position,setPosition]=useState(0),[playing,setPlaying]=useState(false),[message,setMessage]=useState('');
 const selected=rate===1||!slow?asset:slow,turns=selected.turns??[],active=activeAudioTurn(turns,position);
 const playRequest=useRef(0);
 useEffect(()=>{const a=audio.current;return()=>{playRequest.current++;a?.pause();};},[]);
 useImperativeHandle(controls,()=>({start:speed=>{void play(speed,true);}}));
 async function play(speed:number,sequence=false){
  if(!sequence)onCancel();
  const a=audio.current;if(!a)return;setMessage('');
  if(speed!==1&&!slow&&!('preservesPitch' in a)){setMessage('Повільне відтворення недоступне. Скористайтеся звичайним записом.');onFinish(false);return;}
  const request=++playRequest.current;
  const target=speed===1||!slow?asset:slow,newSource=path(runId,itemId,target);
  const changed=a.getAttribute('src')!==newSource;
  flushSync(()=>setRate(speed));
  if(changed||a.error){setPosition(0);a.load();}
  else if(sequence){a.currentTime=0;setPosition(0);}
  a.playbackRate=speed!==1&&!slow?0.75:1;a.preservesPitch=true;onPlay(a);
  try{await a.play();}catch(error){
   // A pause or a newer play request can cancel the old promise without a media failure.
   if(request!==playRequest.current||(error instanceof DOMException&&error.name==='AbortError'))return;
   setPlaying(false);setMessage(unavailableMessage(target));onFinish(false);
  }
 }
 return <section className="media-audio" aria-label={`Запис${number} · ${asset.scope.variety}`}>
  <p>{number&&<strong>Запис{number} · </strong>}{asset.scope.variety} · {active===null?'Аудіозапис':speakerLabel(turns[active]?.speaker)}</p>
  <div className="dialogue-speakers" aria-label="Співрозмовники">{[...new Map(turns.filter(t=>t.character_id).map(t=>[t.character_id,t])).values()].map(turn=>{
   const avatar=avatars.find(a=>a.character_id===turn.character_id&&a.character_version_code===turn.character_version_code);
   return <figure key={turn.character_id} data-character-id={turn.character_id} aria-current={active!==null&&turns[active]?.character_id===turn.character_id?'true':undefined}>
    {avatar&&<img src={path(runId,itemId,avatar)} alt={avatar.alt_text} width="64" height="64"/>}<figcaption>{speakerLabel(turn.speaker)}</figcaption>
   </figure>;
  })}</div>
  <audio ref={audio} src={path(runId,itemId,selected)} preload="none" onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)}
    onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={e=>{
      if(!e.currentTarget.ended)return;
      setPlaying(false);setPosition(0);onFinish(true);
    }}
    onError={()=>{setPlaying(false);setMessage(unavailableMessage(selected));onFinish(false);}}/>
  <button type="button" onClick={()=>void play(1)}>Відтворити</button>
  <button type="button" aria-pressed={rate!==1} onClick={()=>void play(0.75)}>Повільно</button>
  <button type="button" disabled={!playing} onClick={()=>{onCancel();audio.current?.pause();}}>Пауза</button>
  <button type="button" onClick={()=>{if(audio.current){audio.current.currentTime=0;setPosition(0);}void play(rate);}}>Ще раз</button>
  {message&&<p role="status">{message}</p>}
  {transcriptAvailable(selected)&&<details onToggle={e=>{if(e.currentTarget.open)onTranscript();}}><summary>Текст запису</summary>
   {turns.length?<ol>{turns.map((turn,index)=><li key={turn.turn_id} aria-current={active===index?'true':undefined} className={active===index?'active-speaker':''}><strong>{speakerLabel(turn.speaker)}: </strong><span lang={selected.scope.variety}>{turn.text}</span></li>)}</ol>:<p lang={selected.scope.variety}>{selected.transcript}</p>}
  </details>}
 </section>;
}
export function MediaPanel({runId,itemId,hasMedia,onTranscript,variety,showIndividual}:{runId:string;itemId:string;hasMedia:boolean;onTranscript:()=>void;variety:'en-GB'|'en-US'|'cs-CZ';showIndividual:boolean}){
 const [assets,setAssets]=useState<DeliveredMedia[]|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0),container=useRef<HTMLDivElement|null>(null);
 const clips=useRef<Array<ClipControl|null>>([]);
 const sequence=useRef<{index:number;speed:number}|null>(null);
 const [playingIndex,setPlayingIndex]=useState<number|null>(null),[expanded,setExpanded]=useState(showIndividual);
 const normal=assets?.filter(a=>a.kind==='audio'&&a.speed==='normal')??[];
 const multiple=normal.length>1;
 function cancel(){
  sequence.current=null;
  setPlayingIndex(null);
 }
 function stop(){
  cancel();
  container.current?.querySelectorAll('audio').forEach(a=>a.pause());
 }
 // Play the published clips in manifest order. Keep each file and its slow pair intact.
 function start(index:number,speed:number){
  const clip=clips.current[index];
  if(!clip){cancel();return;}
  sequence.current={index,speed};setPlayingIndex(index);
  clip.start(speed);
 }
 function finish(index:number,ok:boolean){
  const current=sequence.current;
  if(!current||current.index!==index)return;
  if(!ok)setExpanded(true);
  if(!ok||index+1>=normal.length){cancel();return;}
  start(index+1,current.speed);
 }
 useEffect(()=>{if(!hasMedia)return;const abort=new AbortController();setAssets(null);setError(false);
  void fetch(`/api/v1/lesson-runs/${runId}/media?item_id=${itemId}`,{credentials:'include',signal:abort.signal}).then(async r=>{if(!r.ok)throw new Error();const data=deliveredMediaListSchema.parse(await r.json());if(!abort.signal.aborted)setAssets(data);}).catch(()=>{if(!abort.signal.aborted)setError(true);});return()=>abort.abort();
 },[runId,itemId,hasMedia,retry]);
 if(!hasMedia)return null;
 return <div ref={container} className="lesson-media" lang="uk">
  {variety==='en-US'&&assets?.some(a=>a.kind==='audio'&&a.scope.variety==='en-GB')&&
   <p className="recording-note">У цій вправі звучить британська англійська.</p>}
  {error?<p role="status">Не вдалося завантажити медіа. <button type="button" onClick={()=>setRetry(retry+1)}>Повторити завантаження</button></p>:assets===null?<p role="status">Завантаження медіа…</p>:null}
  {assets?.filter(a=>a.kind!=='audio'&&(multiple||a.kind!=='avatar'||!assets.some(s=>s.turns?.some(t=>t.character_id===a.character_id)))).map(a=><img key={`${a.asset_id}:${a.asset_version}`} className={a.kind==='avatar'?'portrait':undefined} src={path(runId,itemId,a)} alt={a.decorative?'':a.alt_text} loading="lazy" onError={e=>{e.currentTarget.hidden=true;setError(true);}}/>)}
  {multiple&&<div className="clip-sequence" role="group" aria-label="Послідовне відтворення">
   <p role="status">{playingIndex===null?`Записів у вправі — ${normal.length}`:`Запис ${playingIndex+1} з ${normal.length}`}</p>
   <button type="button" disabled={playingIndex!==null} onClick={()=>start(0,1)}>Відтворити всі</button>
   <button type="button" disabled={playingIndex!==null} onClick={()=>start(0,0.75)}>Усі повільно</button>
   {playingIndex!==null&&<button type="button" onClick={stop}>Зупинити</button>}
   <button className="toggle-clips" type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Сховати окремі записи':'Слухати окремо'}</button>
  </div>}
  <div hidden={multiple&&!expanded}>
  {assets&&normal.map((a,index)=><AudioPlayer key={`${a.asset_id}:${a.asset_version}`} asset={a} slow={assets.find(s=>s.speed==='slow'&&s.normal_asset_id===a.asset_id&&s.normal_asset_version===a.asset_version)} avatars={multiple?[]:assets.filter(a=>a.kind==='avatar')} runId={runId} itemId={itemId}
   controls={value=>{clips.current[index]=value;}} number={multiple?' '+(index+1)+' з '+normal.length:''}
   onFinish={ok=>finish(index,ok)} onCancel={cancel}
   onPlay={current=>container.current?.querySelectorAll('audio').forEach(other=>{if(other!==current)other.pause();})} onTranscript={onTranscript}/>)}
  </div>
 </div>;
}
