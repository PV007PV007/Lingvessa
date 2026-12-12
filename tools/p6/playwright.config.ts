import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
const full=process.env.P6_BROWSER_MODE==='--real-l01';
const moduleMode=process.env.P6_BROWSER_MODE?.startsWith('--module-');
const report=moduleMode?'../../artifacts/p6/'+process.env.P6_BROWSER_MODE!.slice(2)+'-browser.json':
  full?'../../artifacts/p6/l01-real-browser.json':'../../artifacts/p6/l01-browser.json';
export default defineConfig({testDir:'../../tests/browser',testMatch:moduleMode?'p6-module.spec.ts':'p6-l01.spec.ts',workers:1,retries:0,timeout:moduleMode?540000:full?180000:90000,
  reporter:[['list'],['json',{outputFile:fileURLToPath(new URL(report,import.meta.url))}]],
  projects:[{name:'mobile',use:{viewport:{width:390,height:844}}},{name:'desktop',use:{viewport:{width:1280,height:800}}}],
  use:{...(!process.env.CI&&process.env.P6_LOCAL_CHROMIUM?{launchOptions:{executablePath:process.env.P6_LOCAL_CHROMIUM}}:{}),baseURL:process.env.P6_BROWSER_ORIGIN,headless:true,trace:'off',screenshot:'off'}});
