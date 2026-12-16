import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {validateContent,type ContentPayload} from '../../activity-schemas/src/content.js';
import {ContractError} from '../../domain/src/identity.js';
import {isWarmupTarget,warmupPlanSchema} from '../../activity-schemas/src/warmup.js';
import {compileAuthoredUnit} from './authored-unit.js';

// UUIDv8 derived from the ordered content, never from a mutable "latest" pointer.
export function versionId(key:string){
  const hex=createHash('sha256').update(key).digest('hex');
  return [hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-');
}
const roots=['module','level','course'];
const fail=(message:string):never=>{throw new ContractError('INVALID_INPUT',message);};
export function compileAuthoredModule(raw:readonly unknown[]){
  const units=raw.map(compileAuthoredUnit),first=units[0];
  if(!first)throw new ContractError('INVALID_INPUT','Empty module');
  const shared=(c:typeof first)=>roots.map(k=>{
    const e=c.unit.entities.find(v=>v.kind===k)!;
    return {...e,version_id:null,version_code:null};
  });
  const seen=new Set<string>(),codes=new Set<string>(),pins=new Map<string,unknown>();
  const eligible=new Set<string>();
  for(const [position,c] of units.entries()){
    if(!isDeepStrictEqual(shared(c),shared(first))||c.unit.language_id!==first.unit.language_id||
      c.lesson.metadata.position!==position)fail('Module hierarchy, language or lesson order differs');
    const warmup=c.lesson.metadata.warmup;
    if(warmup!==undefined){
      const plan=warmupPlanSchema.parse(warmup);
      if(plan.item_ids.some(id=>!eligible.has(id)))fail('Warm-up requires an earlier, independently answerable text exercise');
    }
    for(const a of c.unit.activities)if(isWarmupTarget(a))eligible.add(a.id);
    for(const pin of c.unit.media_pins){
      if(pins.has(pin.asset_id)&&!isDeepStrictEqual(pins.get(pin.asset_id),pin))fail('Different versions of the same media asset');
      pins.set(pin.asset_id,pin);
    }
    for(const e of c.unit.entities.filter(e=>!roots.includes(e.kind))){
      if(seen.has(e.id)||codes.has(e.stable_code))fail('Ambiguous module entity');
      seen.add(e.id);codes.add(e.stable_code);
    }
  }
  const hashes=units.map(u=>u.sourceHash);
  const hash=createHash('sha256').update(JSON.stringify(hashes)).digest('hex');
  const versionCode='module-'+hash.slice(0,24);
  const parents:ContentPayload[]=[];
  const leafVersions=units.flatMap(c=>c.payloads.filter(p=>!roots.includes(p.kind)));
  let targets=leafVersions.filter(p=>p.kind==='lesson');
  for(const kind of roots){
    const template=first.payloads.find(p=>p.kind===kind)!;
    const refs=targets.map(t=>({relation:'contains',entity_id:t.entity_id,content_version_id:t.content_version_id,
      stable_code:t.stable_code,version_code:t.version_code})).sort((a,b)=>a.stable_code<b.stable_code?-1:1);
    const p=validateContent({...template,content_version_id:versionId(hash+':'+kind),version_code:versionCode,refs,
      schema_version:leafVersions.some(v=>v.schema_version==='1.8')?'1.8':'1.7',
      body:{...shared(first)[parents.length]!.metadata,authored_source_hash:hash,unit_source_hashes:hashes}});
    parents.push(p);targets=[p];
  }
  const versions=[...parents,...leafVersions].map(p=>p.content_version_id);
  if(new Set(versions).size!==versions.length)fail('Duplicate module version');
  return {units,parents,versionIds:versions,versionCode,hash,languageId:first.unit.language_id,courseId:parents[2]!.entity_id};
}
