import {randomUUID} from 'node:crypto';
import type pg from 'pg';
import {isWarmupTarget,warmupPlanSchema,warmupViewSchema,type WarmupView} from '../../packages/activity-schemas/src/warmup.js';
import {reviewStartSchema,reviewSkipSchema} from '../../packages/activity-schemas/src/review.js';
import {activityContractSchema} from '../../packages/activity-schemas/src/lesson.js';
import {buildSession,policy,reviewSurface} from '../../packages/mastery-review/src/index.js';
import type {Candidate} from '../../packages/mastery-review/src/index.js';
import {sha256} from '../../packages/application/src/lesson.js';
import {ContractError,assertUuid} from '../../packages/domain/src/identity.js';
import {resolveActivity} from '../../packages/lesson-engine/src/index.js';
import {transaction} from './database.js';
import {lockLearningProfile} from './learning-lock.js';
import {refreshMastery} from './mastery.js';
import {LessonRepository} from './lessons.js';

type LearningProfile=Awaited<ReturnType<typeof lockLearningProfile>>;
type ReviewInput=ReturnType<typeof reviewStartSchema.parse>;
type PriorPractice={publication:string;position:number;items:Set<string>};

export class ReviewRepository {
  private readonly lessons:LessonRepository;
  // Production wiring always uses stable. Synthetic integration fixtures explicitly inject test.
  // This is a server-owned dependency; learner requests cannot choose a publication channel.
  constructor(private readonly pool:pg.Pool,private readonly contentChannel:'stable'|'test'|'preview'='stable'){this.lessons=new LessonRepository(pool);}
  async start(userId:string,raw:unknown){
    assertUuid(userId);const input=reviewStartSchema.parse(raw);const requestHash=sha256(input);
    return transaction(this.pool,async db=>{
      const profile=await lockLearningProfile(db,userId,input.language_profile_id);
      await this.expire(db,profile.id);
      const existing=(await db.query("SELECT * FROM review_sessions WHERE language_profile_id=$1 AND state='active'",[profile.id])).rows[0];
      if(existing){if(existing.request_hash!==requestHash)throw new ContractError('CONFLICT','Finish or cancel the active Review session before changing filters');return this.view(db,existing.id,userId);}
      await refreshMastery(db,userId,profile.id);
      if(input.collection_id&&!((await db.query("SELECT 1 FROM collections WHERE id=$1 AND user_id=$2 AND language_profile_id=$3 AND status='active'",[input.collection_id,userId,profile.id])).rowCount))throw new ContractError('NOT_FOUND','Collection not found in active language');
      if(input.topic_id&&!((await db.query("SELECT 1 FROM modules WHERE id=$1 AND language_id=$2",[input.topic_id,profile.language_id])).rowCount))throw new ContractError('NOT_FOUND','Topic not found in active language');
      const {now,selection}=await this.select(db,profile,input);
      return this.create(db,userId,profile,input,requestHash,selection,now);
    });
  }

  /** A lesson can offer one optional Review session. The published
   * lesson and its position are never rewritten. Preview is read-only. */
  async warmup(userId:string,runId:string,start=false):Promise<WarmupView>{
    assertUuid(userId);assertUuid(runId);
    return transaction(this.pool,async db=>{
      const owner=(await db.query("SELECT language_profile_id FROM lesson_runs WHERE id=$1 AND user_id=$2 AND run_kind='lesson'",
        [runId,userId])).rows[0];
      if(!owner)throw new ContractError('NOT_FOUND','Lesson run not found');
      const profile=await lockLearningProfile(db,userId,owner.language_profile_id);
      const run=(await db.query(`SELECT r.publication_id,l.module_id,l.position,v.payload->'body'->'warmup' AS plan
        FROM lesson_runs r JOIN lessons l ON l.id=r.lesson_id AND l.language_id=r.language_id
        JOIN content_versions v ON v.id=r.content_version_id AND v.entity_id=r.lesson_id
        WHERE r.id=$1 AND r.user_id=$2 AND r.language_profile_id=$3 AND r.superseded_at IS NULL
          AND r.state='active' AND r.client_sequence=0 AND r.position=0`,[runId,userId,profile.id])).rows[0];
      const off={state:'off'} as const;
      if(!run?.plan)return off;
      const plan=warmupPlanSchema.parse(run.plan);
      const current=async():Promise<WarmupView|undefined>=>{
        const row=(await db.query(`SELECT s.id,s.state,s.position,s.item_count,s.expires_at<=clock_timestamp() AS expired,
          i.lesson_run_id,i.reason,(SELECT count(*)::int FROM review_session_items x WHERE x.session_id=s.id AND x.state='skipped') AS skipped
          FROM review_sessions s LEFT JOIN review_session_items i ON i.session_id=s.id AND i.ordinal=s.position
          WHERE s.user_id=$1 AND s.language_profile_id=$2 AND s.filters->>'warmup_for'=$3
          ORDER BY s.created_at DESC,s.id LIMIT 1`,[userId,profile.id,runId])).rows[0];
        if(!row)return;
        if(row.state==='completed')return {state:'completed',count:row.item_count,skipped:row.skipped};
        if(row.state!=='active'||row.expired)return off;
        return warmupViewSchema.parse({state:'active',session_id:row.id,run_id:row.lesson_run_id,
          position:row.position,count:row.item_count,reason:row.reason});
      };
      const existing=await current();
      if(existing)return existing;
      if(start)await this.expire(db,profile.id);
      // Never cancel, replace or take over ordinary Review.
      if((await db.query("SELECT 1 FROM review_sessions WHERE language_profile_id=$1 AND state='active' AND expires_at>clock_timestamp()",[profile.id])).rowCount)return off;
      const input=reviewStartSchema.parse({language_profile_id:profile.id,topic_id:run.module_id,cap:plan.count});
      if(start)await refreshMastery(db,userId,profile.id);
      const {now,selection}=await this.select(db,profile,input,{
        publication:run.publication_id,position:run.position,items:new Set(plan.item_ids),
      });
      if(selection.length!==plan.count)return off;
      if(!start)return {state:'ready',count:plan.count};
      const filters={...input,warmup_for:runId,warmup_version:plan.version};
      await this.create(db,userId,profile,filters,sha256(filters),selection,now);
      return (await current())??off;
    });
  }

  private async select(db:pg.PoolClient,profile:LearningProfile,input:ReviewInput,prior?:PriorPractice){
      const userId=profile.user_id;
      // Active publication pointers only; every candidate is rooted in the selected profile and pinned content.
      const source=(await db.query(`SELECT DISTINCT p.id AS publication_id,l.position AS lesson_position,pe.entity_id AS lesson_id,cv.id AS content_version_id,cv.payload,
        v.code AS variety,ARRAY(
          SELECT ai.id FROM activity_items ai JOIN publication_entries ae
            ON ae.publication_id=p.id AND ae.entity_id=ai.id AND ae.language_id=lp.language_id
          JOIN content_versions av ON av.id=ae.content_version_id AND av.entity_id=ai.id AND av.language_id=lp.language_id
          WHERE ai.lesson_id=pe.entity_id AND ai.language_id=lp.language_id AND av.payload->>'variety_scope'='common'
        ) AS shared_items FROM language_profiles lp JOIN variants v ON v.id=lp.variant_id AND v.language_id=lp.language_id
        JOIN publication_pointers pp ON pp.language_id=lp.language_id AND pp.channel=$4 JOIN publications p ON p.id=pp.publication_id AND p.language_id=lp.language_id
        JOIN publication_entries pe ON pe.publication_id=p.id AND pe.language_id=lp.language_id
        JOIN lessons l ON l.id=pe.entity_id AND l.language_id=lp.language_id
        JOIN content_versions cv ON cv.id=pe.content_version_id AND cv.language_id=lp.language_id
        WHERE lp.id=$1 AND lp.user_id=$2 AND p.status='published' AND ($3::uuid IS NULL OR l.module_id=$3)`,[profile.id,userId,input.topic_id??null,this.contentChannel])).rows;
      const states=(await db.query('SELECT * FROM knowledge_mastery_states WHERE language_profile_id=$1 AND model_version=$2',[profile.id,policy.model_version])).rows;
      const schedules=(await db.query('SELECT * FROM review_schedules WHERE language_profile_id=$1 AND scheduler_version=$2',[profile.id,policy.scheduler_version])).rows;
      const evidence=(await db.query(`SELECT e.id,e.knowledge_item_id,e.item_id,e.facet FROM evidence_events e
        JOIN activity_attempts a ON a.id=e.attempt_db_id AND a.language_profile_id=e.language_profile_id AND a.user_id=e.user_id
        WHERE e.language_profile_id=$1 AND ($2::uuid IS NULL OR a.publication_id=$2)
        AND ($3::uuid[] IS NULL OR e.item_id=ANY($3::uuid[])) AND NOT EXISTS(
        SELECT 1 FROM mastery_reset_targets t JOIN learning_reset_jobs j ON j.id=t.reset_job_id WHERE t.language_profile_id=e.language_profile_id AND t.knowledge_item_id=e.knowledge_item_id AND t.facet=e.facet AND e.occurred_at<=j.created_at)
        ORDER BY e.occurred_at DESC,e.id DESC`,[profile.id,prior?.publication??null,prior?[...prior.items]:null])).rows;
      const mistakes=(await db.query("SELECT * FROM mistake_instances WHERE language_profile_id=$1 AND status IN ('unresolved','scheduled') AND source_evidence_id=ANY($2::uuid[])",[profile.id,evidence.map(e=>e.id)])).rows;
      const entries=input.collection_id?(await db.query('SELECT knowledge_item_id,content_entity_id FROM collection_entries WHERE collection_id=$1 AND language_profile_id=$2',[input.collection_id,profile.id])).rows:[];
      const types=(await db.query('SELECT id,knowledge_type FROM knowledge_items WHERE language_id=$1',[profile.language_id])).rows;
      const candidates:Candidate[]=[];
      for(const lesson of source)for(const value of (lesson.payload.activities??[]) as Array<{contract?:unknown}>){
        const parsed=activityContractSchema.safeParse(value.contract);if(!parsed.success)continue;const activity=parsed.data;const resolved=resolveActivity(activity);
        if(prior&&(lesson.publication_id!==prior.publication||lesson.lesson_position>=prior.position
          ||!prior.items.has(activity.id)||!isWarmupTarget(activity)))continue;
        // Both published versions must explicitly allow shared English. A common
        // lesson alone cannot authorize another variety's audio or speech policy.
        const sharedText=activity.language==='en'&&lesson.payload.language==='en'&&lesson.payload.variety_scope==='common'
          &&lesson.shared_items.includes(activity.id)&&!activity.presentation.media_refs.length&&activity.response.kind!=='speech';
        if((activity.variety!==lesson.variety&&!sharedText)||activity.response.kind==='none'||resolved.status!=='supported'||resolved.adapter.deferred_to_phase)continue;
        for(const target of activity.learning.knowledge_refs)for(const mapping of activity.learning.evidence_map){
          if(input.skill&&mapping.skill!==input.skill)continue;
          if(input.collection_id&&!entries.some(e=>e.knowledge_item_id===target.knowledge_item_id||e.content_entity_id===target.knowledge_item_id||e.content_entity_id===activity.id||e.content_entity_id===lesson.lesson_id))continue;
          const kind=types.find(t=>t.id===target.knowledge_item_id)?.knowledge_type;
          if(input.mode==='words'&&kind!=='lexeme')continue;
          if(input.mode==='phrases'&&!['chunk','sentence','interaction_move'].includes(kind))continue;
          const state=states.find(s=>s.knowledge_item_id===target.knowledge_item_id&&s.facet===mapping.facet);
          const due=schedules.find(s=>s.knowledge_item_id===target.knowledge_item_id&&s.facet===mapping.facet);
          const unresolved=mistakes.some(m=>m.knowledge_item_id===target.knowledge_item_id&&m.facet===mapping.facet);
          if(input.mode==='mistakes'&&!unresolved)continue;
          const observed=evidence.find(e=>e.knowledge_item_id===target.knowledge_item_id&&e.facet===mapping.facet
            &&(!prior||e.item_id===activity.id));
          if(prior&&!observed)continue;
          candidates.push({knowledge_item_id:target.knowledge_item_id,facet:mapping.facet,skill:mapping.skill,item_id:activity.id,lesson_id:lesson.lesson_id,publication_id:lesson.publication_id,content_version_id:lesson.content_version_id,
            surface:reviewSurface(activity),
            due_at:due?.due_at?.toISOString()??null,unresolved,estimate:state?Number(state.estimate):0.5,uncertainty:state?Number(state.uncertainty):1,
            selected:Boolean(input.topic_id||input.collection_id||input.mode==='all'||input.mode==='words'||input.mode==='phrases'),fresh:!state,source_evidence_id:observed?.id??null});
        }
      }
      const now=new Date();
      return {now,selection:buildSession(candidates,now.toISOString(),input.cap)};
  }
  private async create(db:pg.PoolClient,userId:string,profile:LearningProfile,input:ReviewInput,
      requestHash:string,selection:Candidate[],now:Date){
      const id=randomUUID();
      await db.query(`INSERT INTO review_sessions(id,user_id,language_profile_id,language_id,scheduler_version,model_version,filters,request_hash,state,item_count,eta_seconds,expires_at,completed_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[id,userId,profile.id,profile.language_id,policy.scheduler_version,policy.model_version,input,requestHash,selection.length?'active':'completed',selection.length,selection.length*policy.seconds_per_item,
        new Date(now.getTime()+policy.session_minutes*60000),selection.length?null:now]);
      for(const [ordinal,c]of selection.entries()){
        const run=await this.lessons.startInTransaction(db,userId,{language_profile_id:profile.id,publication_id:c.publication_id,lesson_id:c.lesson_id},{sessionId:id,itemId:c.item_id});
        await db.query(`INSERT INTO review_session_items(session_id,ordinal,user_id,language_profile_id,language_id,lesson_run_id,item_id,knowledge_item_id,facet,skill,reason,source_evidence_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[id,ordinal,userId,profile.id,profile.language_id,run.id,c.item_id,c.knowledge_item_id,c.facet,c.skill,c.reason,c.source_evidence_id??null]);
      }
      return this.view(db,id,userId);
  }
  async get(userId:string,id:string){assertUuid(id);return transaction(this.pool,async db=>{const s=await this.owned(db,id,userId);await this.expire(db,s.language_profile_id);return this.view(db,id,userId);});}
  async skip(userId:string,id:string,raw:unknown){assertUuid(id);const input=reviewSkipSchema.parse(raw);return transaction(this.pool,async db=>{
    const s=await this.owned(db,id,userId);await this.expire(db,s.language_profile_id);const current=(await db.query('SELECT * FROM review_sessions WHERE id=$1 FOR UPDATE',[id])).rows[0];
    const item=(await db.query('SELECT * FROM review_session_items WHERE session_id=$1 AND ordinal=$2',[id,input.expected_position])).rows[0];
    if(item?.state==='skipped')return this.view(db,id,userId);
    if(current.state!=='active'||current.position!==input.expected_position||!item)throw new ContractError('CONFLICT','Review position changed or expired');
    await db.query("UPDATE review_session_items SET state='skipped',completed_at=clock_timestamp() WHERE session_id=$1 AND ordinal=$2",[id,current.position]);
    const next=current.position+1,done=next>=current.item_count;
    await db.query('UPDATE review_sessions SET position=$1,state=$2,completed_at=$3 WHERE id=$4',[next,done?'completed':'active',done?new Date():null,id]);
    // Skip changes session navigation only; it writes no successful attempt/evidence and does not postpone due.
    return this.view(db,id,userId);
  });}
  async cancel(userId:string,id:string){assertUuid(id);return transaction(this.pool,async db=>{await this.owned(db,id,userId);await db.query("UPDATE review_sessions SET state='cancelled',completed_at=clock_timestamp() WHERE id=$1 AND state='active'",[id]);return this.view(db,id,userId);});}
  private async owned(db:pg.PoolClient,id:string,userId:string){assertUuid(userId);const s=(await db.query('SELECT * FROM review_sessions WHERE id=$1 AND user_id=$2',[id,userId])).rows[0];if(!s)throw new ContractError('NOT_FOUND','Review session not found');await lockLearningProfile(db,userId,s.language_profile_id);return s;}
  private async expire(db:pg.PoolClient,profileId:string){await db.query("UPDATE review_sessions SET state='expired',completed_at=clock_timestamp() WHERE language_profile_id=$1 AND state='active' AND expires_at<=clock_timestamp()",[profileId]);}
  private async view(db:pg.PoolClient,id:string,userId:string){const s=(await db.query('SELECT * FROM review_sessions WHERE id=$1 AND user_id=$2',[id,userId])).rows[0];if(!s)throw new ContractError('NOT_FOUND','Review session not found');
    return {...s,items:(await db.query('SELECT ordinal,lesson_run_id,item_id,knowledge_item_id,facet,skill,reason,state,source_evidence_id FROM review_session_items WHERE session_id=$1 ORDER BY ordinal',[id])).rows};}
}
