import {randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import type pg from 'pg';
import {IdentityRepository} from '../../infra/persistence/identity.js';
import {LessonRepository} from '../../infra/persistence/lessons.js';
import {ReviewRepository} from '../../infra/persistence/review.js';
import type {SpeechRepository} from '../../infra/persistence/speech.js';
import type {AssetStore} from '../../packages/application/src/media.js';
import type {AuthoredUnit} from '../../packages/content-tools/src/authored-unit.js';
import {l01BrowserGate} from './l01-browser-gate.js';

export async function moduleBrowser(pool:pg.Pool,store:AssetStore,speech:SpeechRepository,publication_id:string,units:AuthoredUnit[],full:boolean){
  const identity=new IdentityRepository(pool),lessons=new LessonRepository(pool),users=[];
  const profiles=[];
  for(const viewport of ['mobile','desktop']){
    const email=randomUUID()+'@example.invalid',password=randomBytes(32).toString('base64url');
    const id=await identity.provision(email,password),language_profile_id=randomUUID();
    await pool.query(`INSERT INTO language_profiles(id,user_id,language_id,variant_id)
      SELECT $1,$2,$3,id FROM variants WHERE language_id=$3 AND (CASE WHEN $4 THEN is_default ELSE code='en-US' END)`,
      [language_profile_id,id,units[0]!.language_id,viewport==='mobile']);
    for(const unit of units)await lessons.start(id,{language_profile_id,publication_id,lesson_id:unit.lesson_id});
    users.push({viewport,email,password});
    profiles.push({id,language_profile_id,afterChange:viewport==='mobile'?'en-US':'en-GB'});
  }
  await l01BrowserGate(pool,store,speech,full?'--module-full':'--module-text',users);
  const review=new ReviewRepository(pool,'test');
  const topic_id=units[0]!.entities.find(e=>e.kind==='module')!.id;
  for(const {id,language_profile_id,afterChange} of profiles){
    const session=await review.start(id,{language_profile_id,topic_id,mode:'recommended',cap:6});
    assert.equal(session.items.length,6);
    for(const selected of session.items){
      const run=await lessons.get(id,selected.lesson_run_id,true);
      assert.equal(run.manifest.variety,afterChange);
      assert.equal(run.publication_id,publication_id);
      assert.equal(run.dialogue,undefined);
      assert.equal(run.current_activity_id,selected.item_id);
      if(afterChange==='en-US'){
        const activity=run.manifest.activities[run.position]!;
        assert.equal(activity.presentation.media_refs.length,0);
        assert.notEqual(activity.response_kind,'speech');
      }
    }
    await review.cancel(id,session.id);
  }
}
