/// <reference lib="dom" />
import {test,expect,type Route} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {authoredUnitSchema} from '../../packages/content-tools/src/authored-unit.js';
import {checkItemMedia} from '../support/p6-browser-media.js';
import {l01TestSlice} from '../support/p6-authored-slice.js';
test('authored L01: exact media delivery, wrong/reveal, reload, native remediation and result',async({page,baseURL},info)=>{
  const users=JSON.parse(process.env.P6_BROWSER_USERS!) as Array<{viewport:string;email:string;password:string;run_id:string}>;
  const user=users.find(u=>u.viewport===info.project.name)!;
  const origin=new URL(baseURL!).origin;
  // Login through the actual Next proxy. Credentials never enter reports, screenshots or traces.
  expect((await page.request.post('/api/v1/auth/login',{headers:{origin,'x-lingvessa-client':'web'},data:{email:user.email,password:user.password}})).status()).toBe(200);
  const mode=process.env.P6_BROWSER_MODE;expect(['--svg-text-slice','--real-l01']).toContain(mode);
  const full=mode==='--real-l01',raw=JSON.parse(readFileSync('content/english/m01/l01.json','utf8'));
  const unit=full?authoredUnitSchema.parse(raw):l01TestSlice(raw);expect(unit.activities).toHaveLength(full?29:9);
  await page.addInitScript(()=>{document.addEventListener('playing',event=>{
    if(event.target instanceof HTMLAudioElement)event.target.dataset.p6Played=event.target.getAttribute('src')??'';
  },true);});
  let neutral=0;
  await page.goto('/lesson/'+user.run_id);
  // The authenticated route must still deny the same request without a session.
  expect(await page.evaluate(async path=>(await fetch(path,{credentials:'omit',cache:'no-store'})).status,
    '/api/v1/lesson-runs/'+user.run_id+'/media?item_id='+unit.activities[0]!.id)).toBe(401);
  for(const [index,a] of unit.activities.entries()){
    await expect(page.getByText(`English · ${index+1} / ${unit.activities.length}`,{exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:a.presentation.prompt,exact:true})).toBeVisible();
    if(a.stable_code.endsWith('SCENE-EVENING')){
      await page.reload();await expect(page.getByText(`English · ${index+1} / ${unit.activities.length}`,{exact:true})).toBeVisible();
    }
    await page.getByLabel('Автоматично переходити після відповіді').uncheck();
    await checkItemMedia(page,user.run_id,a,unit.media_pins);
    if(a.runtime.transcript_policy){
      const route='/api/v1/lesson-runs/'+user.run_id;
      const view=await page.evaluate(async path=>(await (await fetch(path)).json()).manifest.activities,route);
      expect(view[index].transcript_access.state).toBe('locked');
      expect(view[index].stable_code).toBeUndefined();
      expect(JSON.stringify(view[index])).not.toContain('AUD_ENG_');
      await expect(page.locator('.lesson-media summary')).toHaveCount(0);
      if(a.stable_code.endsWith('LISTEN-HELLO')){
        // Fail an actual media request, including the rejection from play(), then recover on the same source.
        const player=page.locator('.lesson-media .media-audio');
        const audio=player.locator('audio');
        const failed=page.getByText('Запис тимчасово недоступний. Спробуйте ще раз.',{exact:true});
        const failAudio=async (route:Route)=>route.fulfill({status:503,body:''});
        const mediaPath=`**/media/*/*?item_id=${a.id}`;
        await page.route(mediaPath,failAudio);
        await player.getByRole('button',{name:'Відтворити',exact:true}).click();
        await expect(failed).toBeVisible();
        await expect(page.locator('.lesson-media summary')).toHaveCount(0);
        await page.unroute(mediaPath,failAudio);
        await audio.evaluate(element=>{delete (element as HTMLAudioElement).dataset.p6Played;});
        await player.getByRole('button',{name:'Ще раз',exact:true}).click();
        await expect.poll(()=>audio.evaluate(element=>(element as HTMLAudioElement).dataset.p6Played)).toBe(await audio.getAttribute('src'));
        await expect(failed).toHaveCount(0);
        const button=page.getByRole('button',{name:'Текст для доступності (допомога)'});
        await button.focus();await page.keyboard.press('Enter');
        await expect(page.locator('.lesson-media summary')).toBeVisible();
        await audio.dispatchEvent('error');
        await expect(page.getByText('Запис тимчасово недоступний. Текст залишається доступним.',{exact:true})).toBeVisible();
        await page.reload();await expect(page.locator('.lesson-media summary')).toBeVisible();
      }
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(a.response.kind==='speech'){
      await page.getByRole('button',{name:'Увімкнути мікрофон',exact:true}).click();
      await expect(page.getByText('Оцінювання недоступне',{exact:true})).toBeVisible();neutral++;
    }else if(a.stable_code.endsWith('SCENE-MORNING')){
      await page.getByRole('radio',{name:'Goodbye.',exact:true}).check();await page.getByRole('button',{name:'Перевірити',exact:true}).click();
      await expect(page.getByRole('button',{name:'Повторити',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Далі',exact:true})).toHaveCount(0);
      await page.getByRole('button',{name:'Показати відповідь',exact:true}).click();await expect(page.getByText('Завершено з допомогою',{exact:true})).toBeVisible();
    }else{
      for(let n=1;n<(a.presentation.steps?.length??0);n++)await page.getByRole('button',{name:'Наступний приклад',exact:true}).click();
      const policy=a.response.answer_policy;
      if(policy.mode==='single')await page.getByRole('radio',{name:a.presentation.options!.find(o=>o.id===policy.accepted_option_ids![0])!.label,exact:true}).check();
      if(policy.mode==='text')await page.getByRole('textbox',{name:'Ваша відповідь',exact:true}).fill(a.stable_code.endsWith('BUILD-HELLO')?'HELLO':a.stable_code.endsWith('RETRIEVE-BYE')?'Bye':'Could you repeat that please?');
      await page.getByRole('button',{name:policy.mode==='exposure'?'Продовжити':'Перевірити',exact:true}).click();
    }
    if(a.runtime.transcript_policy){
      const toggle=page.locator('.lesson-media summary');
      await toggle.focus();await page.keyboard.press('Enter');
      await expect(page.locator('.lesson-media details[open]')).toContainText(a.feedback.reveal);
    }
    await page.getByRole('button',{name:'Далі',exact:true}).click();
  }
  expect(neutral).toBe(full?2:0);
  await expect(page.getByText('Повторення: невирішених вправ — 1.',{exact:true})).toBeVisible();
  await page.getByRole('radio',{name:'Good morning.',exact:true}).check();await page.getByRole('button',{name:'Перевірити',exact:true}).click();await page.getByRole('button',{name:'Далі',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Урок завершено',exact:true})).toBeVisible();
  await expect(page.getByText('Словниковий запас:',{exact:false})).toBeVisible();
  await expect(page.locator('.result-counts dd').last()).toHaveText('1');
  await page.locator('.result-review summary').click();
  await expect(page.locator('.result-review li')).toHaveCount(1);
  await expect(page.locator('.result-review li')).toContainText('Опрацьовано з допомогою');
  await expect(page.getByRole('link',{name:'До повторення та колекцій',exact:true})).toBeVisible();
  await page.reload();await expect(page.getByRole('heading',{name:'Урок завершено',exact:true})).toBeVisible();
});
