import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
const EXE = `${process.env.HOME}/workspace/tools/media/browsers/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`
const server = spawn('npx', ['vite','preview','--host','127.0.0.1','--port','4173','--bypass-lock'], {stdio:'ignore'})
await new Promise(r=>setTimeout(r,3000))
const browser = await chromium.launch({executablePath:EXE,args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']})
const page = await browser.newPage({viewport:{width:1280,height:800}})
const errs=[]
page.on('pageerror',e=>errs.push(String(e).slice(0,160)))
page.on('requestfailed',r=>errs.push('REQFAIL '+r.url().slice(0,120)))
await page.goto('http://127.0.0.1:4173',{waitUntil:'domcontentloaded',timeout:60000})
await page.waitForTimeout(18000)
console.log('CANVAS', await page.locator('canvas').count())
console.log('ERRORS', JSON.stringify([...new Set(errs)].slice(0,8)))
await page.screenshot({path:'tests/shots/debug-intro.png'})
await browser.close(); server.kill(); process.exit(0)
