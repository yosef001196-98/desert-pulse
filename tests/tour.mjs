import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
const EXE = process.env.CHROME_PATH || `${process.env.HOME}/workspace/tools/media/browsers/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`
const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4175'], { stdio: 'pipe' })
await new Promise((r) => setTimeout(r, 6000))
const browser = await chromium.launch({ executablePath: EXE, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--no-proxy-server'] })
const errors = []
try {
  for (const shot of ['village', 'lake', 'forest', 'plaza']) {
    const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
    page.on('console', (m) => { if (m.type() === 'error') errors.push(shot + ': ' + m.text()) })
    page.on('pageerror', (e) => errors.push(shot + ': ' + String(e)))
    await page.goto(`http://127.0.0.1:4175/?shot=${shot}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.body.innerText.includes('Recast'), null, { timeout: 120000 })
    await page.waitForTimeout(3500)
    await page.screenshot({ path: `tests/shots/green-${shot}.png`, timeout: 120000 })
    console.log('SHOT', shot)
    await page.close()
  }
  const mobile = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  mobile.on('pageerror', (e) => errors.push('mobile: ' + String(e)))
  await mobile.goto('http://127.0.0.1:4175/?shot=village', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await mobile.waitForFunction(() => document.body.innerText.includes('Recast'), null, { timeout: 120000 })
  await mobile.waitForTimeout(2500)
  await mobile.screenshot({ path: 'tests/shots/green-mobile.png', timeout: 120000 })
  console.log('SHOT mobile')
  console.log('CONSOLE ERRORS:', errors.length ? errors : 'none')
  if (errors.length) throw new Error(errors.join(' | '))
  console.log('TOUR PASS')
} finally { await browser.close(); server.kill() }
