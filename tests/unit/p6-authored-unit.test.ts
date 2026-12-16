import {compileAuthoredModule} from '../../packages/content-tools/src/authored-module.js';
import {learnerActivity} from '../../packages/activity-schemas/src/learner.js';
import {activityContractSchema} from '../../packages/activity-schemas/src/lesson.js';
import {practiceUnits} from '../support/p6-module.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileAuthoredUnit,verifyAuthoredMedia} from '../../packages/content-tools/src/authored-unit.js';
import {evaluateActivity} from '../../packages/lesson-engine/src/evaluator.js';
import {loadMediaLibrary} from '../../tools/p5/media-library.js';
import {l01TestSlice} from '../support/p6-authored-slice.js';
const raw=()=>JSON.parse(readFileSync('content/english/m01/l01.json','utf8'));
test('authored L01 resolves shared contracts, source steps and exact immutable media',async()=>{
  const {unit,payloads}=compileAuthoredUnit(raw());
  assert.equal(unit.activities.length,29);assert.equal(payloads.length,44);assert.equal(unit.media_pins.length,35);
  assert.deepEqual([...new Set(unit.entities.filter(e=>e.kind==='activity').map(e=>e.metadata.source_step))],Array.from({length:11},(_,i)=>i+1));
  assert(!unit.activities.some(a=>a.type==='result'),'Step 12 is the native result/remediation flow');
  const library=await loadMediaLibrary(process.cwd(),{metadataOnly:true}),metadata=library.entries.map(e=>e.metadata);
  verifyAuthoredMedia(unit,metadata);
  const changed=structuredClone(metadata);changed.find(m=>m.asset_id===unit.media_pins[0]!.asset_id)!.checksum='0'.repeat(64);
  assert.throws(()=>verifyAuthoredMedia(unit,changed));
  assert.throws(()=>verifyAuthoredMedia(unit,[]));
  const noAvatar=structuredClone(unit);const dialogue=noAvatar.activities.find(a=>a.stable_code.endsWith('-ARRIVAL'))!;
  dialogue.presentation.media_refs=dialogue.presentation.media_refs.filter(r=>!r.asset_stable_code.startsWith('AV_'));
  assert.throws(()=>verifyAuthoredMedia(noAvatar,metadata));
});
test('authored source rejects lineage, role and pinned-version corruption',()=>{
  const unit=compileAuthoredUnit(raw()).unit;
  for(const mutate of [
    (u:typeof unit)=>{u.activities[0]!.content_version_id=u.entities[0]!.version_id;},
    (u:typeof unit)=>{u.activities[0]!.presentation.media_refs[0]!.asset_version++;},
    (u:typeof unit)=>{u.activities[0]!.presentation.media_refs.push(u.activities[0]!.presentation.media_refs[0]!);},
    (u:typeof unit)=>{u.entities.find(e=>e.kind==='activity')!.parent_id=u.entities[0]!.id;},
  ]){const changed=structuredClone(unit);mutate(changed);assert.throws(()=>compileAuthoredUnit(changed));}
});
test('retrieval accepts configured language variants without promoting typing to speech',()=>{
  const {unit}=compileAuthoredUnit(raw()),get=(suffix:string)=>unit.activities.find(a=>a.stable_code.endsWith(suffix))!;
  const repeat=get('RETRIEVE-REPEAT');
  for(const text of ['Can you repeat, please?','could you repeat that please','Can you repeat please'])assert.equal(evaluateActivity(repeat,{kind:'text',text}).result,'correct');
  assert.equal(evaluateActivity(repeat,{kind:'text',text:'Thank you'}).result,'incorrect');
  assert.equal(evaluateActivity(get('BUILD-HELLO'),{kind:'text',text:'HELLO'}).result,'correct');
  assert.equal(evaluateActivity(get('BUILD-HELLO'),{kind:'text',text:'helo'}).result,'incorrect');
  assert(!unit.activities.filter(a=>a.response.kind!=='speech').some(a=>a.learning.evidence_map.some(m=>['speaking','pronunciation'].includes(m.skill))));
  const repair=get('-REPAIR');assert(!repair.presentation.media_refs.some(r=>r.asset_stable_code==='AUD_ENG_M01_DIALOGUES_L01_REPAIR'));
});
test('hosted SVG/text test slice retains nine whole activities under separate version pins',()=>{
  const full=compileAuthoredUnit(raw()).unit,slice=l01TestSlice(full);
  assert.equal(slice.activities.length,9);assert.equal(slice.media_pins.length,5);
  for(const a of slice.activities){const original=full.activities.find(o=>o.id===a.id)!;assert.notEqual(a.content_version_id,original.content_version_id);assert.deepEqual({...a,content_version_id:original.content_version_id},original);}
  assert(slice.entities.every(e=>e.version_id!==full.entities.find(f=>f.id===e.id)!.version_id));
});
test('publication references are canonical even when the lesson starts in a different teaching order',()=>{
  const {payloads}=compileAuthoredUnit(l01TestSlice(raw()));
  const lesson=payloads.find(p=>p.kind==='lesson')!;
  const suffix=(code:string)=>code.slice('E-A1-M01-L01-'.length);
  assert.deepEqual(lesson.refs.map(r=>suffix(r.stable_code)),[
    'FUNCTION-REPEAT','FUNCTION-THANKS','FUNCTION-UNCLEAR','REGISTER','RETRIEVE-BYE','RETRIEVE-REPEAT','RETRIEVE-THANKS','SCENE-EVENING','SCENE-MORNING',
  ]);
  assert.deepEqual(lesson.activities!.slice(0,2).map(a=>suffix(a.stable_code)),['SCENE-MORNING','SCENE-EVENING']);
  const repair=compileAuthoredUnit(raw()).payloads.find(p=>p.stable_code==='E-A1-M01-L01-REPAIR')!;
  assert.deepEqual(repair.refs.map(r=>[r.relation,r.stable_code]),[['knowledge','ENG_K_DONT_UNDERSTAND'],['knowledge','ENG_K_REPEAT'],['outcome','E-A1-M01-OUTCOME-CONTACT']]);
});

test('module has one pinned hierarchy, correct order, coherent audio pairs and 118 executable activities',async()=>{
  const units=practiceUnits(true);
  const plan=compileAuthoredModule(units);
  const lib=await loadMediaLibrary(process.cwd(),{metadataOnly:true});
  for(const u of units)verifyAuthoredMedia(u,lib.entries.map(e=>e.metadata));
  assert.deepEqual(units.map(u=>u.activities.length),[29,21,25,21,22]);
  assert.equal(plan.parents[0]!.refs.length,5);
  assert.equal(plan.versionIds.length,209);
  const assets=units.flatMap(u=>u.media_pins.map(p=>p.asset_id));
  assert.equal(new Set(assets).size,111);
  const pins=new Map(lib.entries.map(e=>[e.metadata.asset_id,e.metadata]));
  const models=(a:typeof units[number]['activities'][number])=>a.presentation.media_refs
    .map(r=>pins.get(r.asset_id)!).filter(m=>m.kind==='audio'&&m.speed==='normal');
  const l3=units[2]!.activities;
  const from=l3.find(a=>a.stable_code.endsWith('WHERE-FROM'))!;
  const voices=models(from);
  assert.equal(new Set(voices.map(v=>v.voice_id)).size,2);
  assert.equal(voices.map(v=>v.transcript).join(' — '),from.presentation.stimulus);
  const dictation=l3.find(a=>a.type==='dictation')!;
  const spelling=models(dictation).map(v=>v.transcript).join('');
  assert.equal(spelling,'ALEX');
  assert.equal(evaluateActivity(dictation,{kind:'text',text:spelling}).result,'correct');
  assert.equal(evaluateActivity(dictation,{kind:'text',text:'Alec'}).result,'incorrect');
  assert.deepEqual(dictation.learning.evidence_map.map(m=>[m.skill,m.facet]),[['writing','spelling']]);
  assert.equal(learnerActivity(dictation).transcript_access?.state,'locked');
  for(const intro of units[1]!.activities.slice(0,3)){
    const model=models(intro)[0]!;
    assert.equal(model.transcript,intro.presentation.stimulus);
    assert(model.turns![0]!.character_id);
  }
  for(const a of units[3]!.activities.filter(v=>v.type==='role_play')){
    const voice=models(a)[0]!;
    assert.equal(voice.voice_id,models(units[1]!.activities[0]!)[0]!.voice_id);
    assert.equal(a.presentation.stimulus,'Maya: '+voice.transcript);
  }
  assert.throws(()=>compileAuthoredModule(units.toReversed()));
  const duplicate=structuredClone(units);
  duplicate[1]!.entities[0]!.title+=' Other';
  assert.throws(()=>compileAuthoredModule(duplicate));
});
test('legacy readers preserve transcripts and all 35 L01 media pins; new policy fails closed',()=>{
  const old=compileAuthoredUnit(JSON.parse(readFileSync('tests/fixtures/p6/legacy/l01.json','utf8'))).unit;
  const unit=compileAuthoredUnit(raw()).unit;
  assert.deepEqual(unit.media_pins,old.media_pins);
  assert(old.entities.every(e=>!unit.entities.some(n=>n.version_id===e.version_id)));
  const prior=old.activities.find(a=>a.type==='listening_detail')!;
  prior.presentation.accessibility.transcript='legacy';
  assert.equal(learnerActivity(prior).presentation.accessibility.transcript,'legacy');
  const guarded=unit.activities.filter(a=>a.runtime.transcript_policy);
  assert.equal(guarded.length,4);
  for(const item of guarded){
    const secret='hidden passage';
    item.presentation.accessibility.transcript=secret;
    item.presentation.stimulus=secret;item.presentation.steps=[secret];
    item.presentation.segments=[{language:'en',text:secret,speaker:'NAME'}];
    item.runtime.optional_ai={capability:'hint',deterministic_fallback:secret};
    const hidden=learnerActivity(item);
    assert.equal(hidden.transcript_access?.state,'locked');
    assert(!JSON.stringify(hidden).includes(secret));assert(!JSON.stringify(hidden).includes('AUD_ENG_'));
    assert(!hidden.stable_code);assert(!hidden.presentation.instruction_key);
    assert.equal(item.presentation.stimulus,secret);
    assert(!activityContractSchema.safeParse({...item,schema_version:'1.7'}).success);
    assert(!activityContractSchema.safeParse({...item,runtime:{...item.runtime,presentation_seed:'HELLO'}}).success);
  }
});
test('recognized full form prompts retry; targets take precedence and unrelated text stays ordinary',()=>{
  const units=practiceUnits(true);
  for(const locale of ['en-GB','en-US'] as const){
    const a=units[1]!.activities.find(a=>a.stable_code.endsWith('SHORT-I'))!;
    const p=a.response.answer_policy;
    a.variety=locale;p.normalization.locale=locale;
    const evaluate=(text:string)=>evaluateActivity(a,{kind:'text',text});
    for(const value of ["I'm","I’m","Iʼm"," i’M! "])assert.equal(evaluate(value).result,'correct');
    assert.equal(evaluate(' I  AM. ').feedback_code,'target_form_needed');
    assert.equal(evaluate('I am').result,'incorrect');
    assert.equal(evaluate('I are').feedback_code,undefined);
    assert(!JSON.stringify(learnerActivity(a)).includes('recognized_non_target'));
    assert(!activityContractSchema.safeParse({...a,schema_version:'1.7'}).success);
    p.recognized_non_target!.texts.push("I'm");
    assert.equal(evaluate("I'm").feedback_code,undefined);
    const role=units[2]!.activities.find(a=>a.type==='role_play')!;
    role.variety=locale;role.response.answer_policy.normalization.locale=locale;
    assert.equal(evaluateActivity(role,{kind:'text',text:'I am from Ukraine.'}).result,'correct');
  }
});

test('optional warm-ups reference distinct, earlier, standalone text activities under both publications',()=>{
  for(const full of [true,false]){
    const units=practiceUnits(full);
    const plan=compileAuthoredModule(units);
    const meta=plan.units[3]!.lesson.metadata.warmup as {count:number;item_ids:string[]};
    assert.equal(meta.count,4);assert.equal(meta.item_ids.length,8);
    for(const target of [meta.item_ids[1]!,units[3]!.activities[0]!.id,units[4]!.activities[0]!.id,
      units[0]!.lesson_id,units[2]!.activities.find(a=>a.type==='role_play')!.id,
      ...(full?[units[2]!.activities.find(a=>a.type==='dictation')!.id]:[])]){
      const copy=structuredClone(units);
      const lesson=copy[3]!.entities.find(e=>e.kind==='lesson')!;
      lesson.metadata.warmup={...meta,item_ids:[target,...meta.item_ids.slice(1)]};
      assert.throws(()=>compileAuthoredModule(copy));
    }
    const lesson=units[4]!.entities.find(e=>e.kind==='lesson')!;
    const recap=lesson.metadata.warmup as {count:number;item_ids:string[]};
    assert.equal(recap.count,6);assert.equal(recap.item_ids.length,10);
    for(const value of [0,11,2.5]){lesson.metadata.warmup={...recap,count:value};assert.throws(()=>compileAuthoredModule(units));}
  }
});

test('four exchanges have turn-specific, server-only goals and legal examples for both typed routes',()=>{
  const units=practiceUnits(true);
  const sequences=[
    ['greet_and_name','give_origin','ask_origin','give_name','give_origin','return_close'],
    ['greet','ask_to_repeat','give_name','give_origin','greet','give_name','give_origin','return_close'],
  ];
  for(const [index,unit] of units.slice(3).entries()){
    const turns=unit.activities.filter(a=>a.type==='dialogue_chain'||a.type==='role_play');
    assert.deepEqual(turns.map(a=>a.response.answer_policy.production?.goal),sequences[index]);
    for(const a of turns){
      const policy=a.response.answer_policy;
      assert.equal(policy.production?.kind,'turn');
      assert(!JSON.stringify(learnerActivity(a)).includes('answer_policy'));
      assert(!a.learning.evidence_map.some(m=>m.skill==='speaking'||m.skill==='pronunciation'));
      for(const value of [a.feedback.reveal,...policy.accepted_text!]){
        const receipt=evaluateActivity(a,{kind:'text',text:value.replaceAll("'","’")});
        assert.equal(receipt.result,'correct');
        assert.equal(receipt.evaluator_version,'typed-goal-1');
        assert.equal(receipt.answer_policy_version,'1.1.0');
      }
      const bad=evaluateActivity(a,{kind:'text',text:'This is a different answer.'});
      assert.equal(bad.result,'incorrect');assert.equal(bad.feedback,a.feedback.incorrect);
      assert(!activityContractSchema.safeParse({...a,type:'full_typing'}).success);
      assert(!activityContractSchema.safeParse({...a,schema_version:'1.7'}).success);
      assert(!activityContractSchema.safeParse({...a,runtime:{...a.runtime,evaluator_version:'deterministic-1.0.0'}}).success);
      const missing=structuredClone(a);delete missing.response.answer_policy.production;
      assert(!activityContractSchema.safeParse(missing).success);
    }
  }
  const reply=(suffix:string,text:string)=>evaluateActivity(units.flatMap(u=>u.activities)
    .find(a=>a.stable_code.endsWith(suffix))!,{kind:'text',text}).result;
  assert.equal(reply('L04-ROLE-NAME',"Hello, I’m Daniel!"),'correct');
  assert.equal(reply('L04-ROLE-NAME',"I'm Maya."),'incorrect');
  assert.equal(reply('R01-DIALOGUE-REPAIR','Could you repeat your name, please?'),'correct');
  assert.equal(reply('R01-DIALOGUE-REPAIR','What is your name?'),'incorrect');
  assert.equal(reply('R01-FINAL-FROM',"I'm from Ukraine."),'incorrect');
  assert.equal(reply('R01-FINAL-CLOSE','Nice to meet you.'),'incorrect');
});

test('paragraph feedback locates the first failed sentence without scoring fragments or extra text',()=>{
  const unit=practiceUnits(true)[3]!;
  const a=unit.activities.find(a=>a.stable_code.endsWith('-PROFILE'))!;
  const answer=(text:string)=>evaluateActivity(a,{kind:'text',text});
  const policy=a.response.answer_policy;
  const guide=policy.production!;
  assert(guide.kind==='paragraph');
  assert.equal(new Set(policy.accepted_text).size,32);
  for(const text of policy.accepted_text!)assert.equal(answer(text.replaceAll('. ','.\n')).result,'correct');
  assert.equal(answer("My name’s Maya. I am from Ukraine. I'm a student. Nice to meet you!").result,'correct');
  for(const [position,text] of [
    "I'm Eva. I'm from Ukraine. I'm a student.",
    "I'm Maya. I'm a student. I'm from Ukraine.",
    "I'm Maya. I'm from Ukraine.",
    "I'm Maya. I'm from Ukraine. I'm a student. I am eight.",
  ].entries()){
    const v=answer(text);
    assert.equal(v.result,'incorrect');assert.equal(v.feedback,guide.cues[position]);
    assert.equal(v.error_category,'form');
  }
  assert.equal(answer("I'm Maya. I'm from Ukraine. I'm a student. Nice to meet you. Extra.").result,'incorrect');
  assert.equal(answer("I'm Maya. I'm from Ukraine. I'm student.").feedback,guide.cues[2]);
  assert(!JSON.stringify(learnerActivity(a)).includes(guide.cues[0]!));
  assert(!JSON.stringify(learnerActivity(a)).includes('accepted_text'));
  const invalid=structuredClone(unit);
  invalid.activities.find(t=>t.id===a.id)!.feedback.reveal="I'm someone else.";
  assert.throws(()=>compileAuthoredUnit(invalid));
  policy.accepted_text=policy.accepted_text!.filter(text=>!text.endsWith('Nice to meet you.'));
  assert.throws(()=>compileAuthoredUnit(unit));
});

test('every possible warm-up set varies the task and avoids the answers in the fixed opening',()=>{
  const units=practiceUnits(true);
  type Task=typeof units[number]['activities'][number];
  const normal=(s:string)=>s.normalize('NFC').toLowerCase().replace(/[’ʼ]/gu,"'").replace(/[.,!?]/gu,'').trim();
  const answers=(a:Task)=>{
    const p=a.response.answer_policy;
    if(p.mode==='text')return p.accepted_text!.map(normal);
    assert.equal(p.mode,'single');
    return p.accepted_option_ids!.map(id=>normal(a.presentation.options!.find(o=>o.id===id)!.label));
  };
  function subsets(pool:Task[],n:number):Task[][]{
    if(!n)return [[]];
    return pool.flatMap((a,i)=>subsets(pool.slice(i+1),n-1).map(tail=>[a,...tail]));
  }
  for(const [index,unit] of units.slice(3).entries()){
    const plan=unit.entities.find(e=>e.kind==='lesson')!.metadata.warmup as {count:number;item_ids:string[]};
    const opening=new Set(unit.activities.slice(0,plan.count).flatMap(answers));
    const earlier=units.slice(0,index+3).flatMap(u=>u.activities);
    const pool=plan.item_ids.map(id=>earlier.find(a=>a.id===id)!);
    const sets=subsets(pool,plan.count);
    assert.equal(sets.length,index===0?70:210);
    for(const group of sets){
      const questions=group.map(a=>normal(a.presentation.prompt+' '+(a.presentation.stimulus??'')));
      assert.equal(new Set(questions).size,plan.count);
      assert(!group.flatMap(answers).some(value=>opening.has(value)));
      assert.equal(new Set(group.map(a=>a.response.kind)).size,index===0?1:2);
    }
  }
});
