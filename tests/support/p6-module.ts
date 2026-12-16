import {readFileSync} from 'node:fs';
import {authoredUnitSchema,type AuthoredUnit} from '../../packages/content-tools/src/authored-unit.js';
import {versionId} from '../../packages/content-tools/src/authored-module.js';

export const files=['l01','l02','l03','l04','r01'].map(name=>'content/english/m01/'+name+'.json');
export function practiceUnits(full:boolean){
  return files.map(path=>{
    const unit=authoredUnitSchema.parse(JSON.parse(readFileSync(path,'utf8')));
    if(full)return unit;
    // A distinct test publication. Select only complete activities without any media dependencies.
    unit.activities=unit.activities.filter(a=>!a.presentation.media_refs.length&&a.response.kind!=='speech');
    const ids=new Set(unit.activities.flatMap(a=>[a.id,...a.learning.knowledge_refs.map(k=>k.knowledge_item_id),
      ...a.learning.outcome_refs.map(o=>o.outcome_id)]));
    unit.entities=unit.entities.filter(e=>ids.has(e.id)||['lesson','module','level','course'].includes(e.kind));
    unit.media_pins=[];
    return repin(unit,'text','Text practice only; separate disposable versions.');
  });
}
export function repin(unit:AuthoredUnit,version:string,scope:string){
  unit.scope=scope;
  for(const e of unit.entities){
    e.version_id=versionId(e.version_id+':'+version);
    e.version_code+='-'+version;
  }
  for(const a of unit.activities)a.content_version_id=unit.entities.find(e=>e.id===unit.lesson_id)!.version_id;
  return unit;
}
