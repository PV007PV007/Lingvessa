import type { LearnerRun } from '../../../../packages/activity-schemas/src/learner';

export function DialogueHistory({run}:{run:LearnerRun}){
  const history=run.dialogue;
  if(!history?.previous.length)return null;
  return <section className="exchange" aria-label="Попередні репліки">
    <header>Діалог · репліка {history.turn} з {history.total}</header>
    <ol>{history.previous.map(turn=>{
      const item=run.manifest.activities.find(a=>a.id===turn.item_id);
      if(!item)return null;
      return <li key={turn.item_id}>
        {item.presentation.stimulus&&<p lang={item.variety}>{item.presentation.stimulus}</p>}
        <p className="my-reply"><small>{turn.source==='learner'?'Ви':'Зразок'}</small>
          <span lang={item.variety}>{turn.reply}</span></p>
      </li>;
    })}</ol>
  </section>;
}
