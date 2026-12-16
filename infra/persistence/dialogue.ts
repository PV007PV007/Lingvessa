import type pg from 'pg';
import type { LessonManifest } from '../../packages/activity-schemas/src/lesson.js';
import { dialogueSchema, type Dialogue } from '../../packages/activity-schemas/src/learner.js';

/** Consecutive text turns sharing an instruction and interaction type form one exchange.
 * Only the current owned lesson may request this projection. Review is a single item.
 * Keep the pinned manifest and the original attempts as the only sources of truth. */
export async function readDialogue(db:pg.PoolClient,run:{
  id:string; user_id:string; content_version_id:string; position:number; client_sequence:string|number;
  manifest:LessonManifest; run_kind:'review'|'lesson'; state:'active'|'completed'|'remediation'; superseded_at:Date|null;
}):Promise<Dialogue|undefined>{
  if(run.run_kind!=='lesson'||run.state==='completed'||run.superseded_at)return;
  const items=run.manifest.activities,current=items[run.position];
  if(!current||!['dialogue_chain','role_play'].includes(current.type))return;
  const matches=(index:number)=>{
    const item=items[index];
    return item?.type===current.type&&item.presentation.instruction_key===current.presentation.instruction_key
      &&item.response.kind==='text'&&!item.runtime.transcript_policy;
  };
  if(!matches(run.position))return;
  let first=run.position,last=run.position;
  while(matches(first-1))first--;
  while(matches(last+1))last++;
  if(first===last)return;
  const previous:Dialogue['previous']=[];
  if(first<run.position){
    const rows=await db.query(`SELECT DISTINCT ON (item_id) item_id,
      CASE WHEN intent='reveal' THEN feedback ELSE response->>'text' END AS reply,
      CASE WHEN intent='reveal' THEN 'example' ELSE 'learner' END AS source
      FROM activity_attempts WHERE user_id=$1 AND lesson_run_id=$2 AND content_version_id=$3
        AND item_id=ANY($4::uuid[]) AND client_sequence<=$5 AND outcome IN ('correct','assisted')
        AND (intent='reveal' OR (intent='submit' AND response->>'kind'='text'))
      ORDER BY item_id,client_sequence DESC`,
      [run.user_id,run.id,run.content_version_id,items.slice(first,run.position).map(a=>a.id),run.client_sequence]);
    const byItem=new Map(rows.rows.map(r=>[r.item_id,r]));
    for(const item of items.slice(first,run.position)){
      const turn=byItem.get(item.id);
      if(turn)previous.push(turn);
    }
  }
  return dialogueSchema.parse({turn:run.position-first+1,total:last-first+1,previous});
}
