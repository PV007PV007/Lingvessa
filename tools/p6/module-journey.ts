import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type pg from 'pg';
import type {ContentRepository} from '../../infra/persistence/content.js';
import type {MediaRepository} from '../../infra/persistence/media.js';
import type {SpeechRepository} from '../../infra/persistence/speech.js';
import type {AuthoredUnit} from '../../packages/content-tools/src/authored-unit.js';
import {ReviewRepository} from '../../infra/persistence/review.js';
import {warmupPlanSchema} from '../../packages/activity-schemas/src/warmup.js';
import {LessonRepository} from '../../infra/persistence/lessons.js';
import {MasteryRepository} from '../../infra/persistence/mastery.js';
import {lessonSummarySchema} from '../../packages/activity-schemas/src/lesson-result.js';
import {importAuthoredModule} from '../../infra/persistence/authored-unit.js';
import {command} from '../../tests/support/p4-fixtures.js';

export async function moduleJourney(pool:pg.Pool,content:ContentRepository,author:string,reviewer:string,
  user:string,profile:string,units:AuthoredUnit[],media?:MediaRepository,speech?:SpeechRepository){
  const lessons=new LessonRepository(pool);
  const mastery=new MasteryRepository(pool);
  const production:number[]=[];
  const plan=await importAuthoredModule(pool,author,units);
  assert.equal(plan.status,'loaded');
  assert.deepEqual(await importAuthoredModule(pool,author,units),{...plan,status:'unchanged'});
  await assert.rejects(importAuthoredModule(pool,user,units),{code:'FORBIDDEN'});
  const changed=structuredClone(units);
  changed.at(-1)!.activities[0]!.presentation.prompt+=' Altered';
  await assert.rejects(importAuthoredModule(pool,author,changed),{code:'CONFLICT'});
  for(const id of plan.versionIds){
    const v=(await pool.query(`SELECT checksum,revision,EXISTS(SELECT 1 FROM approvals WHERE target_content_version_id=$1) AS reviewed
      FROM content_versions WHERE id=$1`,[id])).rows[0];
    if(v.reviewed)continue; // L01 may be reused unchanged; the publish trigger checks all gates again.
    await content.validateVersion(id);
    for(const gate of ['linguistic','pedagogical','technical','accessibility','media','originality'])
      await content.approve(reviewer,id,v.checksum,v.revision,gate,'approved','DISPOSABLE_TEST_PERMISSION_ONLY; no owner approval.');
  }
  const publication_id=randomUUID();
  const {courseId,languageId,versionCode,versionIds}=plan;
  await content.publish({id:publication_id,actorId:reviewer,courseId,languageId,channel:'test',versionCode,versionIds});
  const pointer=(await pool.query("SELECT revision FROM publication_pointers WHERE course_id=$1 AND channel='test'",[courseId])).rows[0];
  await content.activate(reviewer,publication_id,pointer?.revision??null);
  assert.equal((await content.catalog(languageId,'test'))[0].id,publication_id);
  const pinCount=new Set(units.flatMap(u=>u.media_pins.map(p=>p.asset_id))).size;
  assert.equal(Number((await pool.query('SELECT count(*) FROM publication_assets WHERE publication_id=$1',[publication_id])).rows[0].count),pinCount);
  let activities=0,contractions=0,guarded=0,unavailable=0;
  const review=new ReviewRepository(pool,'test');
  const warmups:number[]=[];
  for(const unit of units){
    const start={publication_id,lesson_id:unit.lesson_id,language_profile_id:profile};
    let run=await lessons.start(user,start);
    assert(!('production' in await mastery.runSummary(user,run.id)));
    const meta=unit.entities.find(e=>e.id===unit.lesson_id)!.metadata;
    if(meta.warmup){
      const {count,item_ids}=warmupPlanSchema.parse(meta.warmup);
      await assert.rejects(review.warmup(author,run.id,true),{code:'NOT_FOUND'});
      assert.deepEqual(await review.warmup(user,run.id),{state:'ready',count});
      assert.deepEqual(await new ReviewRepository(pool).warmup(user,run.id),{state:'off'});
      const [first,again]=await Promise.all([review.warmup(user,run.id,true),review.warmup(user,run.id,true)]);
      assert.deepEqual(first,again);
      assert.equal(first.state,'active');
      const session=await review.get(user,first.session_id);
      assert.equal(session.items.length,count);
      const ids=new Set<string>(),kinds=new Set<string>();
      for(let position=0;position<count;position++){
        const view=await review.warmup(user,run.id);
        assert.equal(view.state,'active');
        assert.equal(view.position,position);
        const item=session.items[position];
        assert(item.source_evidence_id&&item_ids.includes(item.item_id));
        assert.equal(view.run_id,item.lesson_run_id);
        const exercise=await lessons.get(user,view.run_id);
        const a=units.flatMap(u=>u.activities).find(x=>x.id===item.item_id)!;
        assert.equal(exercise.current_activity_id,a.id);
        assert.equal(exercise.publication_id,publication_id);
        assert.equal(a.presentation.media_refs.length,0);
        ids.add(a.id);kinds.add(a.response.kind);
        if(position===0){
          const bad=a.response.kind==='text'?{kind:'text' as const,text:'Try once more'}:
            {kind:'single' as const,option_id:a.presentation.options!.find(o=>!a.response.answer_policy.accepted_option_ids!.includes(o.id))!.id};
          assert.equal((await lessons.submit(user,exercise.id,command(exercise,a,bad))).outcome,'incorrect');
          assert.deepEqual(await review.warmup(user,run.id,true),view);
        }
        const right=command(await lessons.get(user,exercise.id),a);
        const receipt=await lessons.submit(user,exercise.id,right);
        assert.equal(receipt.outcome,'correct');
        assert.deepEqual(await lessons.submit(user,exercise.id,right),{...receipt,replayed:true});
      }
      assert.equal(ids.size,count);
      assert.equal(kinds.size,meta.unit_kind==='recap'?2:1);
      assert.deepEqual(await review.warmup(user,run.id,true),{state:'completed',count,skipped:0});
      assert.deepEqual(await lessons.get(user,run.id),run);
      warmups.push(count);
    }else assert.deepEqual(await review.warmup(user,run.id),{state:'off'});
    const repair=unit.activities.find(a=>a.stable_code.endsWith('-DIALOGUE-REPAIR'));
    for(const a of unit.activities){
      assert.equal(run.current_activity_id,a.id);
      const pos=run.position,view=run.manifest.activities[pos]!;
      const rubric=a.response.answer_policy.production;
      if(rubric){
        assert(!JSON.stringify(view).includes('accepted_text'));
        if(rubric.kind==='paragraph'||a.stable_code.endsWith('-FINAL-FROM')){
          const draft=rubric.kind==='paragraph'?"I'm Maya. I'm from Ukraine. I'm student.":'I Poland.';
          const attempt=command(run,a,{kind:'text',text:draft});
          const rejected=await lessons.submit(user,run.id,attempt);
          assert.equal(rejected.outcome,'incorrect');
          assert.equal(rejected.feedback,rubric.kind==='paragraph'?rubric.cues[2]:a.feedback.incorrect);
          assert.equal(rejected.run.current_activity_id,a.id);
          assert.deepEqual(await lessons.submit(user,run.id,attempt),{...rejected,replayed:true});
          if(rubric.kind==='turn')assert.deepEqual(await lessons.hint(user,run.id),{hint:a.feedback.remediation});
          run=await lessons.get(user,run.id,true);
        }
      }
      if(a.id===repair?.id){
        const incorrect=command(run,a,{kind:'text',text:'Unaccepted private draft'});
        assert.equal((await lessons.submit(user,run.id,incorrect)).outcome,'incorrect');
        run=await lessons.get(user,run.id,true);
        assert.equal(run.dialogue?.previous.length,1);
        assert(!JSON.stringify(run.dialogue).includes('private draft'));
        const reveal=command(run,a,{kind:'none'},true);
        const model=await lessons.submit(user,run.id,reveal);
        assert.equal(model.outcome,'assisted');
        assert.deepEqual(await lessons.submit(user,run.id,reveal),{...model,replayed:true});
        run=await lessons.get(user,run.id,true);
        assert.equal(run.dialogue?.turn,3);
        assert.equal(run.dialogue?.total,4);
        assert.equal(run.dialogue?.previous.length,2);
        assert.deepEqual(run.dialogue?.previous.at(-1),{item_id:a.id,reply:model.feedback,source:'example'});
        assert.equal((await lessons.get(user,run.id)).dialogue,undefined);
        await assert.rejects(lessons.get(author,run.id,true),{code:'NOT_FOUND'});
        activities++;continue;
      }
      if(a.response.kind==='speech'){
        assert(speech);
        const job=await speech.create(user,randomUUID(),{attempt_id:randomUUID(),language_profile_id:profile,lesson_run_id:run.id,item_id:a.id,content_version_id:run.content_version_id});
        assert.equal(job.outcome,'speech_unavailable');
        run=await speech.next(user,run.id,job.job_id);unavailable++;activities++;continue;
      }
      if(a.runtime.transcript_policy){
        assert(media);guarded++;
        assert.equal(view.transcript_access?.state,'locked');
        assert.equal(view.stable_code,undefined);
        assert.equal(view.presentation.accessibility.transcript,undefined);
        assert(view.presentation.media_refs.every(r=>!r.asset_stable_code));
        const locked=await media.forRun(user,run.id,a.id);
        assert(locked.every(m=>!m.transcript&&!m.turns?.some(t=>t.text)));
        await assert.rejects(media.recordTranscriptSupport(user,run.id,a.id),{code:'FORBIDDEN'});
        await assert.rejects(lessons.hint(user,run.id),{code:'FORBIDDEN'});
        await assert.rejects(lessons.submit(user,run.id,command(run,a,{kind:'single',option_id:'INVALID'})),{code:'INVALID_INPUT'});
        if(!a.runtime.transcript_policy.allow_accessibility_override)
          await assert.rejects(media.recordTranscriptSupport(user,run.id,a.id,'accessibility_override'),{code:'FORBIDDEN'});
        if(guarded===1){
          await Promise.all([1,2].map(()=>media.recordTranscriptSupport(user,run.id,a.id,'accessibility_override')));
          assert.equal((await lessons.start(user,start)).manifest.activities[pos]!.transcript_access?.reason,'accessibility_override');
          assert.equal((await pool.query("SELECT count(*) FROM audit_events WHERE actor_id=$1 AND target_id=$2 AND action='media.transcript_accessibility_override'",[user,run.id])).rows[0].count,'1');
        }
        if(guarded===2){
          const answer=a.presentation.options!.find(o=>!a.response.answer_policy.accepted_option_ids!.includes(o.id))!;
          const bad=command(run,a,{kind:'single',option_id:answer.id});
          await assert.rejects(lessons.submit(user,run.id,bad,'after_attempt'),/P3_FAULT/);
          assert.equal((await lessons.get(user,run.id)).manifest.activities[pos]!.transcript_access?.state,'locked');
          assert.equal((await lessons.submit(user,run.id,bad)).outcome,'incorrect');
          run=await lessons.get(user,run.id);
          assert.equal(run.manifest.activities[pos]!.transcript_access?.reason,'answer_submitted');
        }
      }
      const other=a.response.answer_policy.recognized_non_target;
      if(other){
        contractions++;
        const wrong=command(run,a,{kind:'text',text:other.texts[0]!});
        const receipt=await lessons.submit(user,run.id,wrong);
        assert.equal(receipt.feedback_code,'target_form_needed');
        assert.equal(receipt.outcome,'incorrect');assert.equal(receipt.feedback,other.feedback);
        assert.equal(receipt.run.current_activity_id,a.id);assert(receipt.run.retry_available);
        assert.deepEqual(await lessons.submit(user,run.id,wrong),{...receipt,replayed:true});
        const rows=await pool.query(`SELECT a.content_schema_version,a.feedback_code,a.error_category,e.result_class,e.skill
          FROM activity_attempts a JOIN evidence_events e ON e.attempt_id=a.attempt_id AND e.user_id=a.user_id WHERE a.attempt_id=$1`,[wrong.attempt_id]);
        assert.equal(rows.rows.length,a.learning.evidence_map.length);
        for(const row of rows.rows){
          assert.equal(row.content_schema_version,'1.8');assert.equal(row.feedback_code,'target_form_needed');
          assert.equal(row.error_category,'form');assert.equal(row.result_class,'negative');assert.notEqual(row.skill,'vocabulary');
        }
        run=await lessons.get(user,run.id);
      }
      const accepted=await lessons.submit(user,run.id,command(run,a));
      assert.equal(accepted.outcome,a.response.kind==='none'?'accepted':'correct');
      run=await lessons.get(user,run.id);activities++;
      if(a.runtime.transcript_policy){
        assert(media);
        assert.equal(run.manifest.activities[pos]!.transcript_access?.state,'available');
        const available=await media.forRun(user,run.id,a.id);
        assert(available.some(m=>m.kind==='audio'&&m.transcript));
        for(const m of available)assert(m.turns?.every(t=>t.text)??true);
        const stored=(await pool.query('SELECT assistance FROM activity_attempts WHERE attempt_id=$1',[accepted.attempt_id])).rows[0].assistance;
        assert.equal(stored.transcript_access_before_attempt.reason,guarded===1?'accessibility_override':guarded===2?'answer_submitted':'attempt_required');
      }
    }
    if(repair){
      run=await lessons.get(user,run.id,true);
      assert.equal(run.state,'remediation');assert.equal(run.current_activity_id,repair.id);
      assert.equal(run.dialogue?.previous.length,1);
      assert.equal(run.dialogue?.previous[0]?.source,'learner');
      assert.equal((await lessons.submit(user,run.id,command(run,repair))).outcome,'assisted');
      run=await lessons.get(user,run.id,true);
      assert.equal(run.dialogue,undefined);
    }
    assert.equal(run.state,'completed');assert.equal(run.unresolved_count,0);
    const targets=unit.activities.filter(a=>a.response.answer_policy.production);
    const summary=lessonSummarySchema.parse(await mastery.runSummary(user,run.id));
    assert.equal(summary.practice?.items.length,unit.activities.length);
    if(targets.length){
      await assert.rejects(mastery.runSummary(author,run.id),{code:'NOT_FOUND'});
      const expected=targets.map(a=>({
        item_id:a.id,goal:a.response.answer_policy.production!.goal,
        status:a.id===repair?.id?'revealed':a.stable_code.endsWith('-PROFILE')?'corrected':
          a.stable_code.endsWith('-FINAL-FROM')?'hinted':'independent',
      }));
      assert.deepEqual(summary.production,expected);
      assert.deepEqual((await mastery.runSummary(user,run.id)).production,expected);
      production.push(expected.length);
    }else assert.equal(summary.production,undefined);
  }
  assert.equal(contractions,media?4:3);
  assert.equal(guarded,media?16:0);assert.equal(unavailable,media?6:0);
  assert.equal((await pool.query("SELECT count(*) FROM evidence_events WHERE language_profile_id=$1 AND skill IN ('speaking','pronunciation')",[profile])).rows[0].count,'0');
  assert(Number((await pool.query('SELECT count(*) FROM review_schedules WHERE language_profile_id=$1',[profile])).rows[0].count)>0);
  assert.deepEqual(warmups,[4,6]);
  assert.deepEqual(production,media?[7,8]:[4,8]);
  return {publication_id,warmups,production,hash:plan.hash,versions:versionIds.length,units:units.length,activities,contractions,guarded,unavailable,media_pins:pinCount};
}
