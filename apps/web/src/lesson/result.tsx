import {useEffect,useState} from 'react';
import {lessonSummarySchema,type LessonSummary} from '../../../../packages/activity-schemas/src/lesson-result';
import type {LearnerRun} from '../../../../packages/activity-schemas/src/learner';
import {ProductionResult} from './production-result';

const labels:Record<string,string>={
  vocabulary:'Словниковий запас',grammar:'Граматика',listening:'Аудіювання',
  speaking:'Говоріння',writing:'Письмо',pronunciation:'Вимова',
};

export function LessonResult({run,embedded}:{run:LearnerRun;embedded:boolean}){
  const [summary,setSummary]=useState<LessonSummary>();
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{
      try{
        const r=await fetch(`/api/v1/lesson-runs/${run.id}/summary`,{credentials:'include',cache:'no-store',signal:controller.signal});
        if(!r.ok)throw new Error();
        const data=lessonSummarySchema.parse(await r.json());
        if(data.run_id!==run.id)throw new Error();
        if(!controller.signal.aborted)setSummary(data);
      }catch{if(!controller.signal.aborted)setFailed(true);}
    })();
    return ()=>controller.abort();
  },[run.id,retry]);
  const result=summary?.practice;
  const mistakes=result?.items.filter(i=>i.had_error||i.revealed||i.unresolved)??[];
  const scored=result?.items.filter(i=>['correct','incorrect','assisted'].includes(i.outcome))??[];
  const speech=result?.items.filter(i=>i.outcome.startsWith('speech_'))??[];
  const notRated=speech.filter(i=>i.outcome==='speech_unavailable').length;
  const module=result?.module,next=module?.next;
  return <section className="lesson-result">
    <h2>{embedded?'Вправу опрацьовано':'Урок завершено'}</h2>
    <p>{run.unresolved_count?`Залишилося для повторення: ${run.unresolved_count}.`:'Усі вправи опрацьовано.'}</p>
    {failed&&<p role="status">Підсумок недоступний. <button onClick={()=>{setFailed(false);setRetry(v=>v+1);}}>Завантажити підсумок</button></p>}
    {result&&<>
      {scored.length>0&&<dl className="result-counts">
        <div><dt>Правильно з першої спроби</dt><dd>{scored.filter(i=>!i.had_error&&!i.revealed&&i.outcome==='correct').length} з {scored.length}</dd></div>
        <div><dt>Виправлено після помилки</dt><dd>{scored.filter(i=>i.had_error&&!i.revealed&&i.outcome==='correct').length}</dd></div>
        <div><dt>З показом відповіді</dt><dd>{scored.filter(i=>i.revealed).length}</dd></div>
      </dl>}
      {summary?.production&&!embedded&&<ProductionResult run={run} turns={summary.production}/>}
      {mistakes.length>0&&<details className="result-review">
        <summary>Помилки й підказані відповіді ({mistakes.length})</summary>
        <ul>{mistakes.map(i=>{
          const a=run.manifest.activities.find(item=>item.id===i.item_id);
          return a&&<li key={i.item_id}><span lang={a.variety}>{a.presentation.prompt}</span>
            <small>{i.unresolved?'Потрібно повторити':i.revealed?'Опрацьовано з допомогою':'Виправлено'}</small>
          </li>;
        })}</ul>
      </details>}
      {speech.length>0&&<div className="speech-result">
        <h3>Усна практика</h3>
        {speech.length>notRated&&<p>Вимову зараховано у {speech.filter(i=>i.outcome==='speech_correct').length} з {speech.length-notRated} оцінених вправ.</p>}
        {notRated>0&&<p>Без оцінки — {notRated}. Ці вправи не впливають на результат.</p>}
      </div>}
    </>}
    {summary&&summary.skills.length>0&&<><h3>Поточні навички</h3>
      <ul>{summary.skills.map(s=><li key={s.skill}>{labels[s.skill]}: {s.evidence_count?`${Math.round(s.estimate*100)}% · невизначеність ${Math.round(s.uncertainty*100)}%`:'ще немає самостійних результатів'}</li>)}</ul>
    </>}
    {module&&module.total>1&&<footer>
      <p>Пройдено в модулі — {module.completed} з {module.total}</p>
      {next&&<a className="next-unit" href={'/lesson/'+next.id}>
        {next.unit_kind==='recap'?'Перейти до підсумкового повторення':'Перейти до уроку'} · <span lang={run.manifest.variety}>{next.title}</span> →
      </a>}
    </footer>}
  </section>;
}
