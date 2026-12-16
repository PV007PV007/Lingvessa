'use client';
import { useEffect, useRef, useState, useReducer } from 'react';
import type { LearnerRun } from '../../../../packages/activity-schemas/src/learner';
import { ApiProblem, LessonApiClient, UnsentAttemptQueue } from '../../../../packages/api-client/src/lesson';
import type { AttemptCommand, AttemptResult } from '../../../../packages/api-client/src/lesson';
import type { ActivityResponse } from '../../../../packages/lesson-engine/src/evaluator';
import { lessonPlayerReducer, mayAutoAdvance } from '../../../../packages/lesson-engine/src/state';
import type { LessonPlayerState } from '../../../../packages/lesson-engine/src/state';
import { MediaPanel } from './media';
import { SpeechPanel } from './speech';
import { ActivityRenderer } from './activity';
import { DialogueHistory } from './dialogue-history';
import {Warmup} from './warmup';
import type {WarmupView} from '../../../../packages/activity-schemas/src/warmup';
import { LessonResult } from './result';
import { IndexedAttemptStorage } from './queue';

export function LessonPlayer({runId,embedded=false,sessionCsrf,onSettled}:{runId:string;embedded?:boolean;sessionCsrf?:()=>string;onSettled?:()=>void}) {
  const [warmup,setWarmup]=useState<WarmupView>({state:'off'});
  const [warmupError,setWarmupError]=useState(false);
  const Wrapper=embedded?'section':'main';
  const [player,dispatch]=useReducer(lessonPlayerReducer,{kind:'loading'});
  const restore=(value:LearnerRun)=>{const state:LessonPlayerState=value.state==='completed'?{kind:'completed',revision:value.revision,unresolved_count:value.unresolved_count}:
    value.state==='remediation'?{kind:'remediation',activity_id:value.current_activity_id!,position:value.position,revision:value.revision,unresolved_count:value.unresolved_count}:
    {kind:'active',activity_id:value.current_activity_id!,position:value.position,revision:value.revision};dispatch({type:'RESUME',state});setRun(value);};
  const [run,setRun]=useState<LearnerRun|null>(null);const [result,setResult]=useState<AttemptResult|null>(null);
  const [notice,setNotice]=useState('Завантаження уроку…');const [busy,setBusy]=useState(true);const [loginRequired,setLoginRequired]=useState(false);
  const [retryCue,setRetryCue]=useState('');
  const [autoAdvance,setAutoAdvance]=useState(false);const csrf=useRef('');const client=useRef<LessonApiClient|null>(null);const queue=useRef<UnsentAttemptQueue|null>(null);
  const inflight=useRef(false);const loading=useRef(false);
  const transcriptRequests=useRef(new Set<string>());
  function recordTranscript(){
    const itemId=run?.manifest.activities[run.position]?.id;if(!itemId)return;
    const key=`${runId}:${itemId}`;if(transcriptRequests.current.has(key))return;
    transcriptRequests.current.add(key);
    // Accessibility remains usable if the audit request fails. Reopening retries it;
    // the server's conservative evidence weighting does not depend on this request.
    void fetch(`/api/v1/lesson-runs/${runId}/media/support`,{method:'POST',credentials:'include',headers:{'content-type':'application/json','x-csrf-token':csrf.current,'x-lingvessa-client':'web'},body:JSON.stringify({item_id:itemId,kind:'transcript'})})
      .then(response=>{if(!response.ok)transcriptRequests.current.delete(key);}).catch(()=>{transcriptRequests.current.delete(key);});
  }
  const [conflictingAttempt,setConflictingAttempt]=useState<string|null>(null);
  const [diagnostic,setDiagnostic]=useState('');const [hint,setHint]=useState('');
  const captureProblem=(error:unknown)=>setDiagnostic(error instanceof ApiProblem?`${error.problem.code} · ${error.problem.correlation_id} · ${run?.content_version_id??runId}`:'');
  async function load() {
    if(loading.current)return;loading.current=true;
    setBusy(true);setNotice('Завантаження уроку…');setDiagnostic('');setConflictingAttempt(null);
    try {
      if(embedded&&sessionCsrf){
        // The authenticated Review parent owns this session token. A second rotation
        // would invalidate its concurrent skip/collection actions on every item mount.
        csrf.current=sessionCsrf();if(!csrf.current)throw new Error('SESSION_UNAVAILABLE');
      }else{
        const session=await fetch('/api/v1/auth/csrf',{method:'POST',headers:{'x-lingvessa-client':'web'},credentials:'include'});
        if(session.status===401){setLoginRequired(true);setNotice('Увійдіть, щоб відновити урок.');return;}
        if(!session.ok)throw new Error('SESSION_UNAVAILABLE');
        csrf.current=(await session.json() as {csrf_token:string}).csrf_token;
      }
      const me=await fetch('/api/v1/me',{credentials:'include'});if(!me.ok)throw new Error('SESSION_UNAVAILABLE');
      const owner=(await me.json() as {id:string}).id;
      client.current=new LessonApiClient(window.location.origin,()=>csrf.current);
      queue.current=new UnsentAttemptQueue(new IndexedAttemptStorage(owner));
      const pending=await queue.current.pending();
      // Replay only this run, in original sequence, with original attempt identities.
      for(const record of pending.filter(entry=>entry.run_id===runId)){
        try{await client.current.submitAttempt(runId,record.command);await queue.current.acknowledge(record.command.attempt_id);}
        catch(error){if(error instanceof ApiProblem&&error.problem.status===409)setConflictingAttempt(record.command.attempt_id);throw error;}
      }
      const fresh=await client.current.getRun(runId,!embedded);
      if(!embedded&&fresh.state==='active'&&fresh.position===0&&!fresh.client_sequence){
        try{setWarmup(await client.current.warmup(runId));setWarmupError(false);}
        catch{setWarmup({state:'off'});setWarmupError(true);}
      }else{setWarmup({state:'off'});setWarmupError(false);}
      restore(fresh);setResult(null);setRetryCue('');setHint('');setLoginRequired(false);setNotice('');
    } catch(error){captureProblem(error);setNotice(error instanceof ApiProblem && error.problem.code==='VERSION_CONFLICT'?'Позиція уроку змінилася. Відновіть її з сервера; непідтверджена відповідь збережена.':'Не вдалося відновити урок. Повторіть спробу, коли з’єднання відновиться.');}
    finally{setBusy(false);loading.current=false;}
  }
  useEffect(()=>{void load();const reconnect=()=>{if(!inflight.current)void load();};window.addEventListener('online',reconnect);return()=>window.removeEventListener('online',reconnect);},[runId]);
  useEffect(()=>{
    if(run?.state==='completed'&&onSettled)onSettled();
  },[run?.state,run?.id]);
  async function changeWarmup(action:'start'|'next'|'cancel'){
    if(!client.current||loading.current)return;
    loading.current=true;setBusy(true);setWarmupError(false);
    try{
      if(action==='cancel'&&warmup.state==='active')await client.current.endWarmup(warmup.session_id);
      const fresh=await client.current.warmup(runId,action==='start');
      setWarmup(fresh);
    }catch{setWarmupError(true);}
    finally{loading.current=false;setBusy(false);}
  }
  async function next(){setHint('');if(!client.current)return;setBusy(true);try{restore(await client.current.getRun(runId,!embedded));setResult(null);setNotice('');}catch{setNotice('Не вдалося відновити позицію. Спробуйте ще раз.');}finally{setBusy(false);}}
  useEffect(()=>{
    const activity=run?.manifest.activities[run.position];
    if(!autoAdvance||!activity?.runtime.auto_advance_allowed||!result||!mayAutoAdvance(player,true))return;
    const timer=setTimeout(()=>void next(),1200);return()=>clearTimeout(timer);
  },[autoAdvance,result]);
  const current=run?.manifest.activities[run.position];
  // Keep an incorrect draft in this form only. A new item, reveal, accepted
  // answer or sign-out unmounts it. No answer text goes into the result summary.
  const editText=current?.response_kind==='text'&&result?.outcome==='incorrect';
  const formKey=editText?'active':result?.attempt_id??'active';
  const access=current?.transcript_access;
  const [transcriptError,setTranscriptError]=useState('');
  async function refreshTranscript(override=false){
    if(!current||!client.current)return;
    setTranscriptError('');
    try{
      if(override){
        const response=await fetch(`/api/v1/lesson-runs/${runId}/media/support`,{method:'POST',credentials:'include',
          headers:{'content-type':'application/json','x-csrf-token':csrf.current,'x-lingvessa-client':'web'},
          body:JSON.stringify({item_id:current.id,kind:'accessibility_override'})});
        if(!response.ok)throw new Error();
      }
      // Preserve the current feedback screen until the learner explicitly advances.
      const fresh=await client.current.getRun(runId);
      setRun(previous=>previous?.id===fresh.id?{...previous,manifest:fresh.manifest}:previous);
    }catch{setTranscriptError(current.id);}
  }
  async function answer(response:ActivityResponse,reveal=false){
    if(!run||!client.current||!queue.current||inflight.current)return;
    const activity=run.manifest.activities[run.position];if(!activity)return;
    inflight.current=true;setBusy(true);setNotice('');setRetryCue('');
    if(player.kind==='incorrect')dispatch({type:'RETRY'});
    const command:AttemptCommand={attempt_id:crypto.randomUUID(),content_version_id:run.content_version_id,item_id:activity.id,
      client_sequence:run.client_sequence+1,intent:reveal?'reveal':response.kind==='none'?'continue':'submit',response,
      presentation:{seed:activity.runtime.presentation_seed,order:activity.runtime.presentation_order},assistance:{hint_count:0,reveal}};
    dispatch({type:'SUBMIT',attempt_id:command.attempt_id});
    let enqueued=false;
    try{
      await queue.current.enqueue({run_id:runId,queued_at:new Date().toISOString(),command});enqueued=true;
      const accepted=await client.current.submitAttempt(runId,command);await queue.current.acknowledge(command.attempt_id);
      dispatch({type:'AUTHORITATIVE_RESULT',attempt_id:accepted.attempt_id,outcome:accepted.outcome,feedback:accepted.feedback,revision:accepted.run.revision});
      setResult(accepted);setRun({...run,client_sequence:command.client_sequence,revision:accepted.run.revision,retry_available:accepted.run.retry_available});
      if(access?.state==='locked')await refreshTranscript();
    }catch(error){
      captureProblem(error);
      dispatch({type:'FAIL',code:error instanceof ApiProblem?error.problem.code:'NETWORK_UNAVAILABLE'});
      if(!enqueued){setNotice('Не вдалося зберегти відповідь у локальній черзі. Відновіть урок і повторіть спробу.');}
      else if(error instanceof ApiProblem&&error.problem.status<500&&error.problem.status!==401){
        await queue.current.acknowledge(command.attempt_id);setNotice('Відповідь не прийнята. Відновіть урок із сервера.');
      }else setNotice('З’єднання перервано. Відповідь збережена й буде повторно надіслана з тим самим номером.');
    }finally{setBusy(false);inflight.current=false;}
  }
  async function exit(){if(!run||!client.current)return;setBusy(true);try{restore(await client.current.exitRun(runId,run.revision,true));setResult(null);}catch{setNotice('Не вдалося завершити повторення. Відновіть урок.');}finally{setBusy(false);}}
  return <Wrapper className="lesson-player">{!embedded&&<header><a href="/">Lingvessa</a><h1>Урок</h1></header>}
    <p role="status" aria-live="polite">{notice}</p>{hint&&<p role="status">{hint}</p>}
    {diagnostic&&<details><summary>Дані для підтримки</summary><code>{diagnostic}</code></details>}
    {conflictingAttempt&&<button disabled={busy} onClick={async()=>{await queue.current?.acknowledge(conflictingAttempt);setConflictingAttempt(null);await load();}}>Відкинути конфліктну відповідь і відновити</button>}
    {loginRequired&&<form onSubmit={async event=>{event.preventDefault();const data=new FormData(event.currentTarget);setBusy(true);
      try{const response=await fetch('/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json','x-lingvessa-client':'web'},credentials:'include',body:JSON.stringify({email:data.get('email'),password:data.get('password')})});
        event.currentTarget?.reset();if(!response.ok){setNotice('Не вдалося увійти. Перевірте дані.');setBusy(false);return;}await load();}catch{setNotice('Сервіс входу недоступний.');setBusy(false);}}}>
      <label>Email<input name="email" type="email" autoComplete="username" required/></label><label>Пароль<input name="password" type="password" autoComplete="current-password" required/></label><button disabled={busy}>Увійти та відновити</button></form>}
    {!loginRequired&&<>
      {run&&!embedded&&run.state==='active'&&!run.client_sequence&&(warmup.state!=='off'||warmupError)&&
        <Warmup view={warmup} busy={busy} error={warmupError}
          change={action=>void changeWarmup(action)}
          dismiss={()=>{setWarmup({state:'off'});setWarmupError(false);}}>
          {warmup.state==='active'&&<LessonPlayer key={warmup.run_id} embedded runId={warmup.run_id}
            sessionCsrf={()=>csrf.current} onSettled={()=>void changeWarmup('next')}/>}
        </Warmup>}
      {run&&run.state!=='completed'&&(warmup.state==='off'||run.client_sequence>0)&&<>{!embedded&&<p>{run.manifest.language==='en'?'English':'Čeština'} · {run.position+1} / {run.manifest.activities.length}</p>}
        {run.state==='remediation'&&<p>Повторення: невирішених вправ — {run.unresolved_count}.</p>}
        {current&&current.response_kind!=='speech'&&<h2 id="activity-prompt" lang={current.variety}>{current.presentation.prompt}</h2>}
        {!embedded&&<DialogueHistory run={run}/>}
        {access?.state==='locked'&&<div lang="uk">
          {!result&&<p>Текст запису відкриється після відповіді.</p>}
          {!result&&access.accessibility_override_allowed&&<button type="button" disabled={busy} onClick={async()=>{
            setBusy(true);try{await refreshTranscript(true);}finally{setBusy(false);}
          }}>Текст для доступності (допомога)</button>}
          {transcriptError===current?.id&&<p role="status">Не вдалося відкрити текст. {result&&<button type="button" disabled={busy} onClick={()=>void refreshTranscript()}>Повторити завантаження тексту</button>}</p>}
        </div>}
        {current&&<MediaPanel key={`media:${run.id}:${run.position}:${access?.state??'legacy'}`} runId={run.id} itemId={current.id}
         variety={run.manifest.variety} showIndividual={access?.state==='available'} hasMedia={current.presentation.media_refs.length>0} onTranscript={recordTranscript}/>}
        {run.manifest.activities[run.position]?.response_kind==='speech'&&<SpeechPanel key={`speech:${run.id}:${run.position}`} run={run} csrf={()=>csrf.current} state={player} dispatch={dispatch} autoAdvance={autoAdvance} onNext={value=>{restore(value);setResult(null);setNotice('');}}/>}
        {run.manifest.activities[run.position]&&run.manifest.activities[run.position]?.response_kind!=='speech'&&<ActivityRenderer key={`${run.id}:${run.position}:${formKey}`} retryCue={retryCue} activity={run.manifest.activities[run.position]!} disabled={busy||result!==null||notice!==''||(!run.retry_available&&run.manifest.activities[run.position]?.response_kind!=='none')} onAnswer={response=>void answer(response)} onTranscript={recordTranscript}/>}
        {result&&<div className="lesson-feedback" aria-live="polite" role="status"><strong>{result.outcome==='correct'?'Правильно':result.outcome==='incorrect'?'Спробуйте ще раз':result.outcome==='assisted'?'Завершено з допомогою':'Продовжуймо'}</strong><p>{result.feedback}</p>
          {result.outcome==='incorrect'?<button disabled={busy||!result.run.retry_available} onClick={()=>{dispatch({type:'RETRY'});if(editText)setRetryCue(result.feedback);setResult(null);}}>Повторити</button>:<button disabled={busy} onClick={()=>void next()}>Далі</button>}</div>}
        {result?.outcome==='incorrect'&&<button disabled={busy} onClick={async()=>{try{const r=await fetch(`/api/v1/lesson-runs/${runId}/hint`,{method:'POST',headers:{'x-csrf-token':csrf.current},credentials:'include'});if(!r.ok)throw new Error();setHint((await r.json() as {hint:string}).hint);}catch{setNotice('Не вдалося отримати підказку.');}}}>Підказка</button>}
        {(!result||result.outcome==='incorrect')&&!['none','speech'].includes(run.manifest.activities[run.position]?.response_kind??'none')&&<button disabled={busy||notice!==''} onClick={()=>void answer({kind:'none'},true)}>Показати відповідь</button>}
        {run.manifest.activities[run.position]?.response_kind!=='speech'&&!run.retry_available&&(!result||result.outcome==='incorrect')&&<p>Спроби вичерпано. Перегляньте відповідь, щоб продовжити.</p>}
        <label><input type="checkbox" checked={autoAdvance} onChange={event=>setAutoAdvance(event.target.checked)}/>Автоматично переходити після відповіді</label>
        {run.state==='remediation'&&<button disabled={busy} onClick={()=>void exit()}>Завершити з невирішеними вправами</button>}
      </>}
      {!onSettled&&run?.state==='completed'&&<LessonResult key={run.id} run={run} embedded={embedded}/>}
      {!embedded&&run&&<p><a href="/">До моїх уроків</a></p>}
      {!onSettled&&<><p><a href={`/review?profile=${run?.language_profile_id??''}`}>До повторення та колекцій</a></p><button disabled={busy} onClick={()=>void load()}>Відновити урок</button></>}
    </>}
  </Wrapper>;
}
