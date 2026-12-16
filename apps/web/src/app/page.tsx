'use client';
import {useEffect,useState} from 'react';
import {assignedLessonsSchema,type AssignedLesson} from '../../../../packages/activity-schemas/src/learner';
import {EnglishPreference} from './english-preference';

const names={'en-GB':'Англійська · Британія','en-US':'Англійська · США','cs-CZ':'Чеська'};

function Course({lessons}:{lessons:AssignedLesson[]}){
  const first=lessons[0]!;
  const done=lessons.filter(r=>r.state==='completed'&&!r.unresolved).length;
  return <section className="course">
    <header><span>{names[first.variety]}</span><h2 lang={first.variety}>{first.module_title}</h2>
      <label>Завершено: {done} з {lessons.length}<progress value={done} max={lessons.length}/></label>
    </header>
    <ol>{lessons.map((r,i)=>{
      const complete=r.state==='completed';
      const label=complete?(r.unresolved?'Для повторення: '+r.unresolved:'Завершено'):
        r.state==='remediation'?'Робота над помилками':r.position?'Продовжити':'Почати';
      return <li key={r.id}><a href={'/lesson/'+r.id}>
        <span className="step" aria-hidden="true">{complete&&!r.unresolved?'✓':String(i+1).padStart(2,'0')}</span>
        <span><small>{r.unit_kind==='recap'?'Повторення':'Урок'} · {complete?r.total:Math.min(r.position+1,r.total)} / {r.total}</small>
          <strong lang={r.variety}>{r.title}</strong></span>
        <span className="action">{label} →</span>
      </a></li>;
    })}</ol>
    <a className="review-link" href={'/review?profile='+first.language_profile_id}>Повторення та колекції →</a>
  </section>;
}

export default function Page(){
  const [rows,setRows]=useState<AssignedLesson[]>([]);
  const [status,setStatus]=useState<'loading'|'login'|'ready'|'error'>('loading');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function load(signal?:AbortSignal){
    try{
      const r=await fetch('/api/v1/lesson-runs/assigned',{credentials:'include',cache:'no-store',...(signal?{signal}:{})});
      if(signal?.aborted)return;
      if(r.status===401){setRows([]);setStatus('login');return;}
      if(!r.ok)throw new Error();
      const items=assignedLessonsSchema.parse(await r.json());
      if(!signal?.aborted){setRows(items);setStatus('ready');}
    }catch{if(!signal?.aborted)setStatus('error');}
  }
  useEffect(()=>{const c=new AbortController();void load(c.signal);
    const onRestore=(e:PageTransitionEvent)=>{if(e.persisted)void load(c.signal);};
    window.addEventListener('pageshow',onRestore);
    return()=>{c.abort();window.removeEventListener('pageshow',onRestore);};},[]);
  async function logout(){
    setBusy(true);setError('');
    try{
      const token=await fetch('/api/v1/auth/csrf',{method:'POST',headers:{'x-lingvessa-client':'web'}});
      if(token.ok){
        const r=await fetch('/api/v1/auth/logout',{method:'POST',headers:{'x-csrf-token':(await token.json()).csrf_token,'x-lingvessa-client':'web'}});
        if(!r.ok&&r.status!==401)throw new Error();
      }else if(token.status!==401)throw new Error();
      setRows([]);setStatus('login');
    }catch{setError('Вийти не вдалося. Спробуйте ще раз.');}finally{setBusy(false);}
  }
  const groups=new Map<string,AssignedLesson[]>();
  for(const row of rows){
    const key=[row.language_profile_id,row.publication_id,row.module_title].join(':');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(row);
  }
  return <main className="desk">
    <nav><strong><span aria-hidden="true">L</span> Lingvessa</strong>
      {status==='ready'&&<button type="button" disabled={busy} onClick={()=>void logout()}>Вийти</button>}</nav>
    {status==='loading'&&<p role="status">Завантажуємо уроки…</p>}
    {status==='error'&&<div role="alert">Не вдалося відкрити уроки. <button type="button" onClick={()=>void load()}>Повторити</button></div>}
    {status==='login'&&<div className="entry">
      <div><h1>Вивчайте мову в діалогах</h1><p>Слухайте, відповідайте й повертайтеся до слів, які варто повторити.</p></div>
      <form onSubmit={async event=>{
        event.preventDefault();const form=event.currentTarget,data=new FormData(form);
        setBusy(true);setError('');
        try{
          const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',
            headers:{'content-type':'application/json','x-lingvessa-client':'web'},
            body:JSON.stringify({email:data.get('email'),password:data.get('password')})});
          if(!r.ok){setError(r.status===429?'Забагато спроб. Спробуйте пізніше.':'Перевірте адресу й пароль.');return;}
          form.reset();await load();
        }catch{setError('Немає з’єднання. Спробуйте ще раз.');}finally{setBusy(false);}
      }}><h2>Вхід до кабінету</h2>
        <label>Електронна пошта<input type="email" name="email" autoComplete="username" required/></label>
        <label>Пароль<input type="password" name="password" autoComplete="current-password" required/></label>
        <button disabled={busy}>Увійти</button>{error&&<p role="alert">{error}</p>}
      </form></div>}
    {status==='ready'&&<><h1>Мої уроки</h1>
      {error&&<p role="alert">{error}</p>}
      <EnglishPreference/>
      {!rows.length&&<p>Призначених уроків ще немає. Коли з’явиться перший урок, ви побачите його тут.</p>}
      {Array.from(groups,([key,lessons])=><Course key={key} lessons={lessons}/>)}</>}
    <footer><span lang="en">English</span> · <span lang="cs">Čeština</span></footer>
  </main>;
}
