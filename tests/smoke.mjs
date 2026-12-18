import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const EXE = process.env.CHROME_PATH ||
  `${process.env.HOME}/workspace/tools/media/browsers/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`
mkdirSync(new URL('./shots', import.meta.url), { recursive: true })

const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4173'], { stdio: 'pipe' })
await new Promise((r) => setTimeout(r, 2500))

const browser = await chromium.launch({ executablePath: EXE, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox','--no-proxy-server'] })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' })
  await page.waitForSelector('canvas', { timeout: 20000 })
  await page.waitForFunction(() => document.body.innerText.includes('ابدأ الرحلة'), null, { timeout: 30000 })
  const title = await page.locator('h1').innerText()
  const objective = await page.getByTestId('objective').innerText()
  console.log('TITLE:', title)
  console.log('OBJECTIVE:', objective)
  await page.screenshot({ path: 'tests/shots/desktop-intro.png' })
  await page.getByRole('button', { name: /ابدأ الرحلة/ }).click()
  await page.waitForTimeout(1200)
  // move forward + jump
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1400); await page.keyboard.up('KeyW')
  await page.keyboard.press('Space'); await page.waitForTimeout(500)
  await page.keyboard.down('KeyA'); await page.waitForTimeout(900); await page.keyboard.up('KeyA')
  await page.screenshot({ path: 'tests/shots/desktop-play.png' })
  const beacons = await page.getByTestId('beacons').innerText()
  console.log('BEACONS HUD:', beacons)

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  mobile.on('pageerror', (e) => errors.push('mobile: ' + String(e)))
  await mobile.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' })
  await page.close()
  await mobile.waitForFunction(() => document.body.innerText.includes('ابدأ الرحلة'), null, { timeout: 60000 })
  await mobile.screenshot({ path: 'tests/shots/mobile-intro.png' })
  console.log('CONSOLE ERRORS:', errors.length ? errors : 'none')
  if (!title.includes('DESERT PULSE')) throw new Error('title missing')
  if (errors.length) throw new Error('console errors: ' + errors.join(' | '))
  console.log('SMOKE PASS')
} finally {
  await browser.close()
  server.kill()
}
