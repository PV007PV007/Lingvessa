import {LocalAssetStore} from '../../packages/provider-adapters/storage/local.js';
import {SpeechRepository} from '../../infra/persistence/speech.js';
import {moduleBrowser} from '../../tools/p6/module-browser.js';
import {test} from 'node:test';
import {moduleJourney} from '../../tools/p6/module-journey.js';
import {practiceUnits} from '../support/p6-module.js';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import pg from 'pg';
import {localDatabaseUrl} from '../../infra/local/database-guard.js';
import {createFoundationPool} from '../../infra/persistence/database.js';
import {IdentityRepository} from '../../infra/persistence/identity.js';
import {command} from '../support/p4-fixtures.js';
import {ReviewRepository} from '../../infra/persistence/review.js';
import {ResetRepository} from '../../infra/persistence/resets.js';
import {LessonRepository} from '../../infra/persistence/lessons.js';
import {ContentRepository} from '../../infra/persistence/content.js';
import {seedBootstrap} from '../../prisma/seed.js';
test('P6 real PostgreSQL: five text practice units in one versioned publication and contraction replay',{timeout:240000},async()=>{
const base=localDatabaseUrl(process.env);
const admin=new pg.Client({connectionString:base,connectionTimeoutMillis:3000}),name='lingvessa_p6_test_'+randomBytes(8).toString('hex'),url=new URL(base);url.pathname='/'+name;
let pool:pg.Pool|undefined,created=false;
try{
  await admin.connect();assert.equal((await admin.query('SHOW server_version_num')).rows[0].server_version_num,'180006');
  await admin.query('CREATE DATABASE "'+name+'" TEMPLATE template0 ENCODING \'UTF8\'');created=true;
  const env={...process.env,LINGVESSA_ENV:'local',DATABASE_URL:url.toString()};
  const migration=spawnSync('pnpm',['db:migrate'],{env,encoding:'utf8',timeout:120000});assert.equal(migration.status,0,'P6 isolated database migration failed');
  await seedBootstrap(env);pool=createFoundationPool(url.toString());
  const identity=new IdentityRepository(pool);
  const password=randomBytes(32).toString('base64url'),suffix=randomUUID();
  const author=await identity.provision('author-'+suffix+'@example.invalid',password),reviewer=await identity.provision('reviewer-'+suffix+'@example.invalid',password);
  const learner=await identity.provision('learner-'+suffix+'@example.invalid',password);
  await pool.query("INSERT INTO user_roles(user_id,role_id) SELECT $1,id FROM roles WHERE stable_code='content_editor'",[author]);
  await pool.query("INSERT INTO user_roles(user_id,role_id) SELECT $1,id FROM roles WHERE stable_code IN ('linguistic_reviewer','pedagogical_reviewer','administrator')",[reviewer]);

  const units=practiceUnits(false),profile=randomUUID();
  await pool.query('INSERT INTO language_profiles(id,user_id,language_id,variant_id) SELECT $1,$2,$3,id FROM variants WHERE language_id=$3 AND is_default',[profile,learner,units[0]!.language_id]);
  const result=await moduleJourney(pool,new ContentRepository(pool),author,reviewer,learner,profile,units);
  assert.equal(result.units,5);
  assert.equal(result.activities,units.reduce((n,u)=>n+u.activities.length,0));
  const lessons=new LessonRepository(pool);
  assert.deepEqual(await lessons.assigned(author),[]);
  const rows=await lessons.assigned(learner);
  assert.deepEqual(rows.map(row=>row.title),units.map(u=>u.entities.find(e=>e.id===u.lesson_id)!.title));
  assert(rows.every(row=>row.state==='completed'&&!row.unresolved&&!('manifest' in row)));
  assert.deepEqual(result.warmups,[4,6]);
  // A learner who has not tried the earlier exercises gets no fabricated history.
  const fresh=await identity.provision('warmup-'+suffix+'@example.invalid',password);
  const profile2=randomUUID(),review=new ReviewRepository(pool,'test');
  await pool.query('INSERT INTO language_profiles(id,user_id,language_id,variant_id) SELECT $1,$2,$3,id FROM variants WHERE language_id=$3 AND is_default',[profile2,fresh,units[0]!.language_id]);
  const begin=(lesson_id:string)=>lessons.start(fresh,{language_profile_id:profile2,publication_id:result.publication_id,lesson_id});
  const target=await begin(units[3]!.lesson_id);
  assert.deepEqual(await review.warmup(fresh,target.id,true),{state:'off'});
  for(const u of units.slice(0,2)){
    const assigned=await begin(u.lesson_id);
    for(const a of u.activities)await lessons.submit(fresh,assigned.id,command(await lessons.get(fresh,assigned.id),a));
  }
  const origin=await begin(units[2]!.lesson_id);
  const wrong=units[2]!.activities[0]!;
  assert.equal((await lessons.submit(fresh,origin.id,command(origin,wrong,{kind:'text',text:'wrong order'}))).outcome,'incorrect');
  const other=await review.start(fresh,{language_profile_id:profile2,mode:'recommended',cap:2});
  assert.deepEqual(await review.warmup(fresh,target.id,true),{state:'off'});
  assert.equal((await review.get(fresh,other.id)).state,'active');
  await review.cancel(fresh,other.id);
  const first=await review.warmup(fresh,target.id,true);
  assert.equal(first.state,'active');
  assert.equal(first.reason,'unresolved_mistake');
  assert.equal((await lessons.get(fresh,first.run_id)).current_activity_id,wrong.id);
  await assert.rejects(review.warmup(learner,target.id),{code:'NOT_FOUND'});
  await review.cancel(fresh,first.session_id);
  assert.deepEqual(await review.warmup(fresh,target.id,true),{state:'off'});
  assert.deepEqual(await lessons.get(fresh,target.id),target);
  // A newly assigned warm-up has no eligible material after an explicit mastery reset.
  const reset=new ResetRepository(pool);
  await reset.reset(fresh,{request_id:randomUUID(),language_profile_id:profile2,scope:'module',
    target_id:units[0]!.entities.find(e=>e.kind==='module')!.id,confirmed:true,reset_mastery:true});
  const resetTarget=await begin(units[3]!.lesson_id);
  assert.notEqual(target.id,resetTarget.id);
  assert.deepEqual(await review.warmup(fresh,resetTarget.id,true),{state:'off'});
  console.log('P6_TEXT_ONLY',result);
  if(process.env.P6_TEXT_BROWSER==='true'){
    const speech=new SpeechRepository(pool,{put:async()=>{throw new Error('No speech expected');},read:async()=>{throw new Error('No speech expected');},delete:async()=>undefined,prune:async()=>0},
      {code:'p6_unavailable',modelVersion:'none-1',available:false,evaluate:async()=>{throw new Error('No speech expected');}},randomBytes(32));
    await moduleBrowser(pool,new LocalAssetStore('artifacts/p6/text-only'),speech,result.publication_id,units,false);
  }
}finally{
  await pool?.end();try{if(created)await admin.query('DROP DATABASE "'+name+'" WITH (FORCE)');}finally{await admin.end();}
}
});
