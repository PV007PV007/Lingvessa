import type {LearnerRun} from '../../../../packages/activity-schemas/src/learner';
import type {ProductionSummary} from '../../../../packages/activity-schemas/src/production';

const goals={
  greet:'Привітатися',greet_and_name:'Привітатися й назвати своє ім’я',
  give_name:'Назвати своє ім’я',give_origin:'Сказати, звідки ви',
  ask_origin:'Запитати, звідки співрозмовник',ask_to_repeat:'Попросити повторити',
  return_close:'Відповісти на слова «Приємно познайомитися»',
  introduce_self:'Написати про себе, свою країну й заняття',
};
const status={
  independent:'З першої спроби',corrected:'Після виправлення',hinted:'З підказкою',
  revealed:'З показом відповіді',unresolved:'Ще треба повторити',
};
const activities={role_play:'Рольова розмова',dialogue_chain:'Діалог',writing:'Розповідь про себе'};

export function ProductionResult({run,turns}:{run:LearnerRun;turns:ProductionSummary}){
  const criteria=new Map(turns.map(t=>[t.item_id,t]));
  const groups=run.manifest.activities.flatMap((item,index)=>{
    const turn=criteria.get(item.id);
    const type=item.type;
    if(!turn||item.response_kind!=='text'||
      (type!=='role_play'&&type!=='dialogue_chain'&&type!=='writing'))return [];
    const previous=run.manifest.activities[index-1];
    const first=!previous||previous.type!==type||!criteria.has(previous.id)||
      previous.presentation.instruction_key!==item.presentation.instruction_key;
    return [{item,turn,heading:first?activities[type]:null}];
  });
  if(!groups.length)return null;
  return <section className="production-result" aria-label="Письмова практика">
    <h3>Письмова практика</h3>
    <p>Відкрийте завдання, щоб пригадати свою відповідь.</p>
    {groups.map(({item,turn,heading})=><div key={item.id}>
      {heading&&<h4>{heading}</h4>}
      <details>
        <summary><span className="turn-result">
          <span>{goals[turn.goal]}</span>
          <small data-state={turn.status}>{status[turn.status]}</small>
        </span></summary>
        <div lang={item.variety}>
          {item.presentation.stimulus&&<p>{item.presentation.stimulus}</p>}
          <p>{item.presentation.prompt}</p>
        </div>
      </details>
    </div>)}
  </section>;
}
