import {useEffect,useRef,type ReactNode} from 'react';
import type {WarmupView} from '../../../../packages/activity-schemas/src/warmup';

const reasons={
  due:'Час повторити',
  unresolved_mistake:'Попрацюймо над попередньою помилкою',
  weak_or_uncertain:'Варто закріпити',
  selected:'З попередніх уроків',
  limited_recycle:'З попередніх уроків',
};

export function Warmup({view,busy,error,change,dismiss,children}:{
  view:WarmupView;busy:boolean;error:boolean;change:(action:'start'|'next'|'cancel')=>void;
  dismiss:()=>void;children:ReactNode;
}){
  const heading=useRef<HTMLHeadingElement>(null);
  const step=view.state==='active'?view.position:null;
  useEffect(()=>{heading.current?.focus();},[step,view.state]);
  return <section className="warmup" aria-label="Персональне повторення">
    <h2 tabIndex={-1} ref={heading}>{view.state==='completed'?'Повторення завершено':'Перед уроком'}</h2>
    {error&&<p role="alert">Не вдалося оновити повторення. <button type="button" disabled={busy}
      onClick={()=>change('next')}>Оновити</button></p>}
    {view.state==='ready'&&<>
      <p>Пригадайте матеріал попередніх уроків. Спершу повторимо те, що вже час згадати або що викликало труднощі.</p>
      <button className="warmup-start" type="button" disabled={busy} onClick={()=>change('start')}>
        Повторити {view.count} {view.count===1?'вправу':view.count<=4?'вправи':'вправ'}
      </button>
    </>}
    {view.state==='active'&&<>
      <div className="warmup-progress" role="status">
        <strong>Вправа {view.position+1} з {view.count}</strong>
        <span>{reasons[view.reason]}</span>
        <progress value={view.position} max={view.count} aria-label="Виконано вправ"/>
      </div>
      {children}
      <button type="button" disabled={busy} onClick={()=>change('cancel')}>Завершити повторення й перейти до уроку</button>
    </>}
    {view.state==='completed'&&<p role="status">Виконано {view.count-view.skipped} з {view.count}. Результати повторення збережено окремо від уроку.</p>}
    {view.state!=='active'&&<button type="button" disabled={busy} onClick={dismiss}>
      {view.state==='ready'?'Почати урок без повторення':'Перейти до уроку'}
    </button>}
  </section>;
}
