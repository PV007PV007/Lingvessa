'use client';
import {useEffect,useState} from 'react';

type Preference={id:string;variety:'en-GB'|'en-US'};

export function EnglishPreference(){
  const [profile,setProfile]=useState<Preference>();
  const [state,setState]=useState<'idle'|'saving'|'saved'|'failed'|'unavailable'>('idle');
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{
      try{
        const r=await fetch('/api/v1/me/language-profiles',{cache:'no-store',signal:controller.signal});
        if(!r.ok)throw new Error();
        const list=await r.json() as Array<{id:string;language:string;variety:string}>;
        const en=list.find(v=>v.language==='en');
        if(en&&(en.variety==='en-GB'||en.variety==='en-US')&&!controller.signal.aborted)
          setProfile({id:en.id,variety:en.variety});
      }catch{if(!controller.signal.aborted)setState('unavailable');}
    })();
    return ()=>controller.abort();
  },[reload]);
  async function change(value:string){
    if(!profile||state==='saving'||value===profile.variety||(value!=='en-GB'&&value!=='en-US'))return;
    setState('saving');
    try{
      const csrf=await fetch('/api/v1/auth/csrf',{method:'POST',headers:{'x-lingvessa-client':'web'}});
      if(!csrf.ok)throw new Error();
      const r=await fetch('/api/v1/me/language-profiles/variety',{
        method:'PUT',headers:{'content-type':'application/json','x-lingvessa-client':'web','x-csrf-token':(await csrf.json()).csrf_token},
        body:JSON.stringify({language_profile_id:profile.id,variety:value}),
      });
      if(!r.ok)throw new Error();
      const saved=await r.json();
      if(saved.variety!==value||saved.language_profile_id!==profile.id)throw new Error();
      setProfile({...profile,variety:value});setState('saved');
    }catch{setState('failed');}
  }
  if(state==='unavailable')return <p role="alert">Налаштування мови недоступні. <button onClick={()=>{setState('idle');setReload(r=>r+1);}}>Спробувати знову</button></p>;
  if(!profile)return null;
  return <section className="english-preference" aria-label="Налаштування англійської">
    <label>Англійська для нових уроків
      <select value={profile.variety} onChange={e=>void change(e.target.value)} disabled={state==='saving'}>
        <option value="en-GB">Британська (en-GB)</option>
        <option value="en-US">Американська (en-US)</option>
      </select>
    </label>
    <p>Призначені уроки й записи зберігають свій варіант англійської.</p>
    {state==='saving'&&<span role="status">Збереження…</span>}
    {state==='saved'&&<span role="status">Вибір збережено.</span>}
    {state==='failed'&&<span role="alert">Вибір не збережено. Спробуйте ще раз.</span>}
  </section>;
}
