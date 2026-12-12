/// <reference lib="dom" />
import {test,expect} from '@playwright/test';
import {practiceUnits} from '../support/p6-module.js';
import {checkItemMedia} from '../support/p6-browser-media.js';

test('Sign in, navigate all assigned lessons, practise target forms and return to saved progress',async({page},info)=>{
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
  const check=page.getByRole('button',{name:'Перевірити',exact:true});
  const input=page.getByRole('textbox',{name:'Ваша відповідь',exact:true});
  let practice=0;
  for(const [index,unit] of units.entries()){
    await expect(page.locator('.course li')).toHaveCount(5);
    await expect(page.getByText('Завершено: '+index+' з 5')).toBeVisible();
    const link=page.locator('.course li a').nth(index);
    await expect(link).toContainText(unit.entities.find(e=>e.id===unit.lesson_id)!.title);
    await link.click();
    for(const [ordinal,a] of unit.activities.entries()){
      await expect(page.getByText(`English · ${ordinal+1} / ${unit.activities.length}`,{exact:true})).toBeVisible();
      await expect(page.getByRole('heading',{name:a.presentation.prompt,exact:true})).toBeVisible();
      await page.getByLabel('Автоматично переходити після відповіді').uncheck();
      if(full)await checkItemMedia(page,new URL(page.url()).pathname.split('/').at(-1)!,a,unit.media_pins);
      if(a.runtime.transcript_policy){
        await expect(page.locator('.lesson-media summary')).toHaveCount(0);
        await expect(page.getByRole('button',{name:'Текст для доступності (допомога)'})).toHaveCount(a.runtime.transcript_policy.allow_accessibility_override?1:0);
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      for(let i=1;i<(a.presentation.steps?.length??0);i++)await page.getByRole('button',{name:'Наступний приклад'}).click();
      const policy=a.response.answer_policy;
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
        if(policy.mode==='text')await input.fill(policy.accepted_text![0]!.replaceAll("'","’"));
        if(policy.mode==='mapping')for(const pair of policy.accepted_pairs!){
          const item=a.presentation.pairs!.find(v=>v.left.id===pair.left)!;
          await page.getByRole('combobox',{name:item.left.label,exact:true}).selectOption(pair.right);
        }
        if(policy.mode==='exposure')await page.getByRole('button',{name:'Продовжити',exact:true}).click();
        else await check.click();
        if(a.runtime.transcript_policy)await expect(page.locator('.lesson-media summary').first()).toBeVisible();
      }
      await page.getByRole('button',{name:'Далі',exact:true}).click();
    }
    await expect(page.getByRole('heading',{name:'Урок завершено',exact:true})).toBeVisible();
    await page.getByRole('link',{name:'До моїх уроків'}).click();
  }
  expect(practice).toBe(full?4:3);
  await expect(page.getByText('Завершено: 5 з 5')).toBeVisible();
  await page.reload();await expect(page.getByText('Завершено: 5 з 5')).toBeVisible();
  await page.getByRole('button',{name:'Вийти',exact:true}).click();
  await expect(page.getByLabel('Пароль')).toBeVisible();
  expect(await page.evaluate(async()=>(await fetch('/api/v1/lesson-runs/assigned')).status)).toBe(401);
});
