import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
const EXE=`${process.env.HOME}/workspace/tools/media/browsers/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`
const server=spawn('npx',['vite','preview','--host','127.0.0.1','--port','4199','--bypass-lock'],{stdio:'pipe'})
await new Promise(r=>setTimeout(r,2500))
const b=await chromium.launch({executablePath:EXE,args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--no-proxy-server']})
const errors=[]
async function shot(name,vp,mobile=false){
 const p=await b.newPage({viewport:vp,hasTouch:mobile,isMobile:mobile})
 p.on('console',m=>{if(m.type()==='error')errors.push(name+': '+m.text().slice(0,200))})
 p.on('pageerror',e=>errors.push(name+': '+String(e).slice(0,200)))
 await p.goto('http://127.0.0.1:4199',{waitUntil:'load'})
 await p.waitForFunction(()=>document.body.innerText.includes('ابدأ الرحلة'),null,{timeout:40000})
 await p.screenshot({path:`tests/shots/${name}-intro.png`})
 await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('ابدأ الرحلة'));b&&b.click()})
 await p.waitForTimeout(1500)
 await p.keyboard.down('KeyW');await p.waitForTimeout(1200);await p.keyboard.up('KeyW')
 await p.keyboard.press('Space');await p.keyboard.press('KeyF');await p.waitForTimeout(700)
 console.log(name,'WALLET',await p.getByTestId('wallet').innerText(),'MINIMAP',await p.getByTestId('minimap').innerText())
 await p.screenshot({path:`tests/shots/${name}-play.png`})
 await p.close()
}
await shot('desktop',{width:1280,height:800})
await shot('mobile',{width:390,height:844},true)
console.log('ERRORS',errors.length?errors:'none')
await b.close();server.kill()
if(errors.length)process.exit(1)
console.log('CHECK PASS')
