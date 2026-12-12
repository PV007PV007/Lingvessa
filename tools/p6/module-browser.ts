import {randomBytes,randomUUID} from 'node:crypto';
import type pg from 'pg';
import {IdentityRepository} from '../../infra/persistence/identity.js';
import {LessonRepository} from '../../infra/persistence/lessons.js';
import type {SpeechRepository} from '../../infra/persistence/speech.js';
import type {AssetStore} from '../../packages/application/src/media.js';
import type {AuthoredUnit} from '../../packages/content-tools/src/authored-unit.js';
import {l01BrowserGate} from './l01-browser-gate.js';

export async function moduleBrowser(pool:pg.Pool,store:AssetStore,speech:SpeechRepository,publication_id:string,units:AuthoredUnit[],full:boolean){
  const identity=new IdentityRepository(pool),lessons=new LessonRepository(pool),users=[];
  for(const viewport of ['mobile','desktop']){
    const email=randomUUID()+'@example.invalid',password=randomBytes(32).toString('base64url');
    const id=await identity.provision(email,password),language_profile_id=randomUUID();
    await pool.query('INSERT INTO language_profiles(id,user_id,language_id,variant_id) SELECT $1,$2,$3,id FROM variants WHERE language_id=$3 AND is_default',[language_profile_id,id,units[0]!.language_id]);
    for(const unit of units)await lessons.start(id,{language_profile_id,publication_id,lesson_id:unit.lesson_id});
    users.push({viewport,email,password});
  }
  await l01BrowserGate(pool,store,speech,full?'--module-full':'--module-text',users);
}
