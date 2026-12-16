/// <reference lib="dom" />
import {test,expect} from '@playwright/test';
import {setTimeout as delay} from 'node:timers/promises';
import {practiceUnits} from '../support/p6-module.js';
import {warmupViewSchema,warmupPlanSchema} from '../../packages/activity-schemas/src/warmup.js';
import {checkItemMedia} from '../support/p6-browser-media.js';

test('Sign in, navigate all assigned lessons, practise target forms and return to saved progress',async({page},info)=>{
  page.setDefaultTimeout(15000);
  const users=JSON.parse(process.env.P6_BROWSER_USERS!) as Array<{viewport:string;email:string;password:string}>;
  const user=users.find(v=>v.viewport===info.project.name)!;
  const full=process.env.P6_BROWSER_MODE==='--module-full';
  expect(['--module-full','--module-text']).toContain(process.env.P6_BROWSER_MODE);
  const units=practiceUnits(full);
  await page.addInitScript(()=>document.addEventListener('playing',event=>{
    if(event.target instanceof HTMLAudioElement)event.target.dataset.p6Played=event.target.getAttribute('src')??'';
  },true));
  await page.goto('/');
  await page.getByLabel('Електронна пошта').fill(user.email);
  await page.getByLabel('Пароль').fill(user.password);
  await page.getByRole('button',{name:'Увійти'}).click();
  const initial=info.project.name==='mobile'?'en-GB':'en-US';
  const variety=page.getByRole('combobox',{name:'Англійська для нових уроків'});
  await expect(variety).toHaveValue(initial);
  const check=page.getByRole('button',{name:'Перевірити',exact:true});
  const input=page.getByRole('textbox',{name:'Ваша відповідь',exact:true});
  let practice=0,firstAnswerAt=0;
  for(const [index,unit] of units.entries()){
    await expect(page.locator('.course li')).toHaveCount(5);
    await expect(page.getByText('Завершено: '+index+' з 5')).toBeVisible();
    const link=page.locator('.course li a').nth(index);
    await expect(link).toContainText(unit.entities.find(e=>e.id===unit.lesson_id)!.title);
    // 118 items, two warm-ups and retries exceed the real 120-actions/minute allowance.
    // Keep the same learner, limits and assertions even on a fast runner.
    if(full&&index===units.length-1){
      const remaining=60_100-(Date.now()-firstAnswerAt);
      if(remaining>0)await delay(remaining);
    }
    await link.click();
    const metadata=unit.entities.find(e=>e.id===unit.lesson_id)!.metadata;
    const panel=page.getByRole('region',{name:'Персональне повторення'});
    if(metadata.warmup){
      const plan=warmupPlanSchema.parse(metadata.warmup);
      const base='/api/v1/lesson-runs/',parent=new URL(page.url()).pathname.split('/').at(-1)!;
      const path=base+parent+'/warmup';
      const read=async()=>warmupViewSchema.parse(await page.evaluate(async url=>(await fetch(url)).json(),path));
      await expect(panel).toBeVisible();
      expect(await read()).toEqual({state:'ready',count:plan.count});
      expect(await page.evaluate(async url=>(await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,path)).toBe(403);
      await panel.getByRole('button',{name:'Повторити '+plan.count}).press('Enter');
      const seen=new Set<string>();
      for(let pos=0;pos<plan.count;pos++){
        await expect(panel.getByText('Вправа '+(pos+1)+' з '+plan.count,{exact:true})).toBeVisible();
        const card=await read();
        if(card.state!=='active')throw new Error('Expected a pinned warm-up item');
        if(pos===1){
          await page.reload();
          await expect(panel.getByText('Вправа 2 з '+plan.count,{exact:true})).toBeVisible();
          expect(await read()).toEqual(card);
        }
        const selected=await page.evaluate(async url=>(await (await fetch(url)).json()).current_activity_id,base+card.run_id);
        expect(plan.item_ids).toContain(selected);expect(seen.has(selected)).toBe(false);seen.add(selected);
        const earlier=units.slice(0,index).flatMap(u=>u.activities).find(a=>a.id===selected)!;
        await expect(panel.locator('#activity-prompt')).toHaveText(earlier.presentation.prompt);
        const answer=earlier.response.answer_policy;
        if(answer.mode==='text'){
          if(!pos&&index===3){
            await input.fill('incorrect');await check.click();
            await panel.getByRole('button',{name:'Повторити',exact:true}).click();
            expect(await read()).toEqual(card);
          }
          await input.fill(answer.accepted_text![0]!);
        }else{
          const label=earlier.presentation.options!.find(o=>o.id===answer.accepted_option_ids![0])!.label;
          await panel.getByRole('radio',{name:label,exact:true}).check();
        }
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        await check.click();
        await panel.getByRole('button',{name:'Далі',exact:true}).click();
      }
      await expect(panel.getByText('Виконано '+plan.count+' з '+plan.count+'.',{exact:false})).toBeVisible();
      expect(await read()).toEqual({state:'completed',count:plan.count,skipped:0});
      await panel.getByRole('button',{name:'Перейти до уроку'}).click();
    }
    await expect(panel).toHaveCount(0);
    const history=page.getByRole('region',{name:'Попередні репліки'});
    let replies:string[]=[];
    for(const [ordinal,a] of unit.activities.entries()){
      await expect(page.getByText(`English · ${ordinal+1} / ${unit.activities.length}`,{exact:true})).toBeVisible();
      await expect(page.getByRole('heading',{name:a.presentation.prompt,exact:true})).toBeVisible();
      if(unit.activities[ordinal-1]?.type!==a.type)replies=[];
      if(replies.length){
        if(replies.length===2)await page.reload();
        await expect(history.locator('.my-reply span')).toHaveText(replies);
        await expect(history.locator('li')).toHaveCount(replies.length);
      }else await expect(history).toHaveCount(0);
      await page.getByLabel('Автоматично переходити після відповіді').uncheck();
      if(full)await checkItemMedia(page,new URL(page.url()).pathname.split('/').at(-1)!,a,unit.media_pins);
      if(full&&a.stable_code.endsWith('Z-NOTE')){
        await expect(page.locator('.recording-note')).toHaveCount(initial==='en-US'?1:0);
        await expect(page.locator('.media-audio')).toHaveAttribute('aria-label','Запис · en-GB');
      }
      if(a.runtime.transcript_policy){
        await expect(page.locator('.lesson-media summary')).toHaveCount(0);
        await expect(page.getByRole('button',{name:'Текст для доступності (допомога)'})).toHaveCount(a.runtime.transcript_policy.allow_accessibility_override?1:0);
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      for(let i=1;i<(a.presentation.steps?.length??0);i++)await page.getByRole('button',{name:'Наступний приклад'}).click();
      const policy=a.response.answer_policy;
      const rubric=policy.production;
      if(rubric?.kind==='paragraph'||a.stable_code.endsWith('-FINAL-FROM')){
        const paragraph=rubric?.kind==='paragraph';
        const draft=paragraph?"I'm Maya. I'm from Ukraine. I'm student.":'I Poland.';
        const cue=paragraph?rubric.cues[2]!:a.feedback.incorrect;
        await expect(input).toHaveValue('');
        await input.fill(draft);
        await check.click();
        await expect(page.locator('.lesson-feedback')).toContainText(cue);
        if(!paragraph){
          await page.getByRole('button',{name:'Підказка',exact:true}).click();
          await expect(page.getByText(a.feedback.remediation,{exact:true})).toBeVisible();
        }
        await page.getByRole('button',{name:'Повторити',exact:true}).press('Enter');
        await expect(input).toBeFocused();
        await expect(input).toHaveValue(draft);
        await expect(input).toHaveAccessibleDescription(cue);
      }
      if(policy.recognized_non_target){
        await input.fill(policy.recognized_non_target.texts[0]!);await check.click();
        await expect(page.locator('.lesson-feedback')).toContainText(policy.recognized_non_target.feedback);
        await expect(page.getByRole('button',{name:'Далі',exact:true})).toHaveCount(0);
        await page.getByRole('button',{name:'Повторити',exact:true}).click();
        practice++;
      }
      if(policy.mode==='speech'){
        await page.getByRole('button',{name:'Увімкнути мікрофон',exact:true}).click();
        await expect(page.getByText('Оцінювання недоступне',{exact:true})).toBeVisible();
      }else{
        if(policy.mode==='single')await page.getByRole('radio',{name:a.presentation.options!.find(o=>o.id===policy.accepted_option_ids![0])!.label,exact:true}).check();
        if(policy.mode==='text'){
          const reply=(rubric?.kind==='paragraph'?policy.accepted_text!.at(-1)!:policy.accepted_text![0]!).replaceAll("'","’");
          await input.fill(reply);
          if(['role_play','dialogue_chain'].includes(a.type))replies.push(reply);
        }
        if(policy.mode==='mapping')for(const pair of policy.accepted_pairs!){
          const item=a.presentation.pairs!.find(v=>v.left.id===pair.left)!;
          await page.getByRole('combobox',{name:item.left.label,exact:true}).selectOption(pair.right);
        }
        if(policy.mode==='exposure')await page.getByRole('button',{name:'Продовжити',exact:true}).click();
        else await check.click();
        if(a.runtime.transcript_policy)await expect(page.locator('.lesson-media summary').first()).toBeVisible();
        if(a.type==='listening_detail'&&a.runtime.transcript_policy){
          for(const avatar of a.presentation.media_refs.filter(r=>r.role.startsWith('avatar_'))){
            const image=page.locator(`.lesson-media img[src*="${avatar.asset_id}"]`);
            await expect(image).toBeVisible();
            await expect.poll(()=>image.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
          }
        }
      }
      await page.getByRole('button',{name:'Далі',exact:true}).click();
      firstAnswerAt ||= Date.now();
    }
    await expect(page.getByRole('heading',{name:'Урок завершено',exact:true})).toBeVisible();
    const result=page.locator('.lesson-result');
    await expect(result).toContainText(`Пройдено в модулі — ${index+1} з 5`);
    const speech=unit.activities.filter(a=>a.response.kind==='speech').length;
    if(speech)await expect(result.locator('.speech-result')).toContainText('Без оцінки — '+speech);
    else await expect(result.locator('.speech-result')).toHaveCount(0);
    const targets=unit.activities.filter(a=>a.response.answer_policy.production);
    const writing=result.getByRole('region',{name:'Письмова практика'});
    if(targets.length){
      await expect(writing.locator('details')).toHaveCount(targets.length);
      const revised=index===3?'corrected':'hinted';
      await expect(writing.locator('[data-state="'+revised+'"]')).toHaveCount(1);
      await expect(writing.locator('[data-state="independent"]')).toHaveCount(targets.length-1);
      await expect(writing).not.toContainText('I Poland.');
      await expect(writing).not.toContainText("I'm student.");
      const first=writing.locator('details').first();
      await first.locator('summary').press('Enter');
      await expect(first.getByText(targets[0]!.presentation.prompt,{exact:true})).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await page.reload();
      await expect(writing.locator('[data-state="'+revised+'"]')).toHaveCount(1);
    }else await expect(writing).toHaveCount(0);
    const corrections=unit.activities.filter(a=>a.response.answer_policy.recognized_non_target||
      a.response.answer_policy.production?.kind==='paragraph'||a.stable_code.endsWith('-FINAL-FROM')).length;
    await expect(result.locator('.result-counts dd').nth(1)).toHaveText(String(corrections));
    if(corrections){
      await result.locator('.result-review summary').click();
      await expect(result.locator('.result-review li')).toHaveCount(corrections);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const nextUnit=units[index+1];
    if(nextUnit){
      await expect(result.locator('.next-unit')).toContainText(nextUnit.entities.find(e=>e.id===nextUnit.lesson_id)!.title);
      if(nextUnit===units.at(-1)){
        await result.getByRole('link',{name:/Перейти до підсумкового повторення/}).click();
        await expect(page.getByRole('button',{name:'Повторити 6 вправ'})).toBeVisible();
        await page.getByRole('button',{name:'Почати урок без повторення'}).click();
        await expect(page.getByRole('heading',{name:nextUnit.activities[0]!.presentation.prompt,exact:true})).toBeVisible();
      }
    }else await expect(result.locator('.next-unit')).toHaveCount(0);
    await page.getByRole('link',{name:'До моїх уроків'}).click();
  }
  expect(practice).toBe(full?4:3);
  await expect(page.getByText('Завершено: 5 з 5')).toBeVisible();
  await page.reload();await expect(page.getByText('Завершено: 5 з 5')).toBeVisible();
  const other=initial==='en-GB'?'en-US':'en-GB';
  const assigned=await page.evaluate(async()=>(await (await fetch('/api/v1/lesson-runs/assigned')).json())[0]);
  expect(assigned.variety).toBe(initial);
  const change={language_profile_id:assigned.language_profile_id,variety:other};
  const unprotected=await page.evaluate(async body=>(await fetch('/api/v1/me/language-profiles/variety',{
    method:'PUT',headers:{'content-type':'application/json','x-lingvessa-client':'web'},body:JSON.stringify(body),
  })).status,change);
  expect(unprotected).toBe(403);
  await variety.selectOption(other);
  await expect(page.getByText('Вибір збережено.')).toBeVisible();
  await page.reload();await expect(variety).toHaveValue(other);
  // The next run uses the saved preference and the completed run keeps its original variant and state.
  const checked=await page.evaluate(async({prior,lesson})=>{
    const headers={'x-lingvessa-client':'web','content-type':'application/json'};
    const path='/api/v1/lesson-runs';
    const old=await (await fetch(path+'/'+prior.id)).json();
    const csrf=await (await fetch('/api/v1/auth/csrf',{method:'POST',headers})).json();
    const started=await fetch(path,{method:'POST',headers:{...headers,'x-csrf-token':csrf.csrf_token},
      body:JSON.stringify({language_profile_id:prior.language_profile_id,publication_id:prior.publication_id,lesson_id:lesson})});
    const fresh=await started.json();
    return [old.state,old.manifest.variety,started.status,fresh.manifest?.variety,fresh.id!==old.id];
  },{prior:assigned,lesson:units[0]!.lesson_id});
  expect(checked).toEqual(['completed',initial,201,other,true]);
  await page.getByRole('button',{name:'Вийти',exact:true}).click();
  await expect(page.getByLabel('Пароль')).toBeVisible();
  expect(await page.evaluate(async()=>(await fetch('/api/v1/lesson-runs/assigned')).status)).toBe(401);
});
