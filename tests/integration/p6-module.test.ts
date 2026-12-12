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
