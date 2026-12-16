/// <reference lib="dom" />
import {expect,type Page} from '@playwright/test';
import {deliveredMediaListSchema} from '../../packages/activity-schemas/src/media-delivery.js';
import type {AuthoredUnit} from '../../packages/content-tools/src/authored-unit.js';

/** Match the learner endpoint and the actual rendered media to the author's immutable pins. */
export async function checkItemMedia(page:Page,runId:string,item:AuthoredUnit['activities'][number],pins:AuthoredUnit['media_pins']){
  const lockedDetail=item.runtime.transcript_policy&&item.type==='listening_detail';
  const refs=item.presentation.media_refs.filter(r=>!lockedDetail||!r.role.startsWith('avatar_')),base='/api/v1/lesson-runs/'+runId+'/media';
  const url=(id:string,version:number)=>base+'/'+id+'/'+version+'?item_id='+item.id;
  if(!refs.length){await expect(page.locator('.lesson-media')).toHaveCount(0);return;}
  // Use the signed-in browser, including its Secure HttpOnly session on loopback.
  const list=await page.evaluate(async path=>{
    const response=await fetch(path,{credentials:'same-origin',cache:'no-store'});
    return {status:response.status,value:response.ok?await response.json() as unknown:null};
  },base+'?item_id='+item.id);
  expect(list.status).toBe(200);
  const assets=deliveredMediaListSchema.parse(list.value);
  if(item.runtime.transcript_policy){
    for(const m of assets){
      expect(m.transcript).toBeUndefined();
      expect(m.turns?.some(t=>t.text)).toBeFalsy();
      if(lockedDetail)for(const turn of m.turns??[]){
        expect(turn.speaker).toMatch(/^SPEAKER_\d+$/);
        expect(turn.character_id).toBeUndefined();
      }
    }
  }
  if(lockedDetail)for(const avatar of item.presentation.media_refs.filter(r=>r.role.startsWith('avatar_'))){
    await expect(page.locator('.lesson-media img')).toHaveCount(0);
    expect(await page.evaluate(async src=>(await fetch(src)).status,url(avatar.asset_id,avatar.asset_version))).toBe(404);
  }
  expect(assets.map(a=>a.asset_id).sort()).toEqual(refs.map(r=>r.asset_id).sort());
  for(const ref of refs){
    const pin=pins.find(p=>p.asset_id===ref.asset_id)!,a=assets.find(m=>m.asset_id===ref.asset_id)!;
    expect([a.asset_version,a.role,a.kind,a.checksum,a.byte_length]).toEqual([pin.asset_version,ref.role,pin.kind,pin.checksum,pin.byte_length]);
    const src=url(a.asset_id,a.asset_version),response=await page.evaluate(async path=>{
      const r=await fetch(path,{credentials:'same-origin',cache:'no-store'}),bytes=await r.arrayBuffer();
      const digest=await crypto.subtle.digest('SHA-256',bytes);
      return {status:r.status,size:bytes.byteLength,sha256:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')};
    },src);
    expect([response.status,response.size,response.sha256]).toEqual([200,pin.byte_length,pin.checksum]);
    if(pin.kind!=='audio'){
      const img=page.locator('.lesson-media img[src="'+src+'"]');await expect(img).toBeVisible();
      await expect.poll(()=>img.evaluate(el=>(el as HTMLImageElement).complete&&(el as HTMLImageElement).naturalWidth>0)).toBe(true);
    }
  }
  const normal=assets.filter(a=>a.kind==='audio'&&a.speed==='normal'),players=page.locator('.lesson-media .media-audio');
  await expect(players).toHaveCount(normal.length);
  const group=page.getByRole('group',{name:'Послідовне відтворення'});
  if(normal.length>1){
    const play=group.getByRole('button',{name:'Відтворити всі',exact:true});
    const slow=group.getByRole('button',{name:'Усі повільно',exact:true});
    const individual=group.getByRole('button',{name:'Слухати окремо',exact:true});
    await expect(individual).toHaveAttribute('aria-expanded','false');
    await expect(players.first()).toBeHidden();
    const clips=page.locator('.lesson-media audio');
    const expected=normal.map(a=>url(a.asset_id,a.asset_version));
    expect(await clips.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('src')))).toEqual(expected);
    if(item.type==='matching'){
      await play.press('Enter');
      await group.getByRole('button',{name:'Зупинити'}).click();
      expect(await clips.evaluateAll(nodes=>nodes.every(n=>(n as HTMLAudioElement).paused))).toBe(true);
    }
    if(item.type==='dictation'){
      const second=expected[1]!;
      await page.route(request=>request.pathname+request.search===second,route=>route.fulfill({status:503}),{times:1});
      await play.click();
      await expect(players.nth(1)).toContainText('Запис тимчасово недоступний. Спробуйте ще раз.');
      await expect(players.locator('summary')).toHaveCount(0);
      expect(await clips.nth(2).evaluate(a=>(a as HTMLAudioElement).paused)).toBe(true);
      await group.getByRole('button',{name:'Сховати окремі записи'}).click();
    }
    const sources=page.locator('.lesson-media');
    await sources.evaluate(el=>{
      el.addEventListener('playing',e=>{
        const audio=e.target;
        if(audio instanceof HTMLAudioElement){
          const urls=JSON.parse(el.dataset.played??'[]') as string[];
          if(urls.at(-1)!==audio.getAttribute('src'))urls.push(audio.getAttribute('src')!);
          el.dataset.played=JSON.stringify(urls);
        }
      },true);
    });
    for(const control of item.type==='dictation'?[play,slow]:[play]){
      await sources.evaluate(el=>{el.dataset.played='[]';});
      await control.press('Enter');
      await expect(group.getByRole('button',{name:'Зупинити'})).toBeVisible();
      await expect(control).toBeEnabled({timeout:20000});
      const ordered=control===play?expected:normal.map(a=>{
        const s=assets.find(m=>m.speed==='slow'&&m.normal_asset_id===a.asset_id&&m.normal_asset_version===a.asset_version)!;
        return url(s.asset_id,s.asset_version);
      });
      expect(await sources.evaluate(el=>JSON.parse(el.dataset.played!))).toEqual(ordered);
      await expect(individual).toHaveAttribute('aria-expanded','false');
    }
    await individual.click();
    await expect(players.first()).toBeVisible();
  }else await expect(group).toHaveCount(0);
  for(const [i,n] of normal.entries()){
    const slows=assets.filter(a=>a.kind==='audio'&&a.speed==='slow'&&a.normal_asset_id===n.asset_id&&a.normal_asset_version===n.asset_version);
    expect(slows).toHaveLength(1);
    const player=players.nth(i),audio=player.locator('audio');
    for(const [asset,button] of [[n,'Відтворити'],[slows[0]!,'Повільно']] as const){
      const src=url(asset.asset_id,asset.asset_version);
      await audio.evaluate(el=>{delete (el as HTMLAudioElement).dataset.p6Played;});
      await player.getByRole('button',{name:button,exact:true}).click();
      await expect(audio).toHaveAttribute('src',src);
      // A native playing event on this exact source confirms decoder/playback success even on short words.
      await expect.poll(()=>audio.evaluate(el=>(el as HTMLAudioElement).dataset.p6Played)).toBe(src);
      expect(await audio.evaluate(el=>(el as HTMLAudioElement).duration)).toBeGreaterThan(0);
    }
    if((n.turns?.length??0)>1){
      const speakers=new Set(n.turns!.map(t=>t.character_id));expect(speakers.size).toBe(2);
      for(const id of speakers)await expect(player.locator('figure[data-character-id="'+id+'"] img')).toBeVisible();
      await expect(player.locator('figure[aria-current="true"]')).toHaveCount(1);
    }
  }
}
