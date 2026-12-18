// LLM adapter fallback tests — no network, no real key.
// Compiles src/llm/client.ts to a temp ESM file, then exercises it with
// mocked fetch: not-configured, HTTP error, network throw, timeout, success.
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert'

const out = mkdtempSync(join(tmpdir(), 'dp-llm-'))
execFileSync('npx', ['tsc', 'src/llm/client.ts', '--ignoreConfig', '--outDir', out, '--module', 'esnext',
  '--target', 'es2022', '--moduleResolution', 'bundler', '--skipLibCheck'], { stdio: 'inherit' })
const { createLlmClient, obeliskWhisper, fallbackWhisper } = await import(join(out, 'client.js'))

const cfg = { apiKey: 'test-key-not-real', baseUrl: 'https://example.invalid/v1', model: 'deepseek-chat' }

// 1. Not configured -> null, whisper = fallback
const off = createLlmClient({ apiKey: '' })
assert.equal(off.isConfigured(), false)
assert.equal(await off.chat([{ role: 'user', content: 'hi' }]), null)
assert.equal(await obeliskWhisper({ beaconsLit: 3 }, off), fallbackWhisper({ beaconsLit: 3 }))
console.log('PASS not-configured fallback')

// 2. HTTP error -> null
const httpErr = createLlmClient(cfg, async () => ({ ok: false, status: 401, json: async () => ({}) }))
assert.equal(await httpErr.chat([{ role: 'user', content: 'hi' }]), null)
console.log('PASS http-error fallback')

// 3. Network throw (offline) -> null, never throws
const offline = createLlmClient(cfg, async () => { throw new Error('offline') })
assert.equal(await obeliskWhisper({ beaconsLit: 3 }, offline), fallbackWhisper({ beaconsLit: 3 }))
console.log('PASS offline fallback')

// 4. Timeout -> abort -> null (fetch that only rejects on abort signal)
const slow = createLlmClient({ ...cfg, timeoutMs: 50 }, (url, opts) =>
  new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(new Error('aborted')))))
assert.equal(await slow.chat([{ role: 'user', content: 'hi' }]), null)
console.log('PASS timeout fallback')

// 5. Success -> trimmed text, correct endpoint + auth header
let seen
const ok = createLlmClient(cfg, async (url, opts) => {
  seen = { url, auth: opts.headers.Authorization, body: JSON.parse(opts.body) }
  return { ok: true, json: async () => ({ choices: [{ message: { content: '  يا بطل، النبض سامعك ✨  ' } }] }) }
})
assert.equal(await obeliskWhisper({ beaconsLit: 3, choice1: 'sun' }, ok), 'يا بطل، النبض سامعك ✨')
assert.equal(seen.url, 'https://example.invalid/v1/chat/completions')
assert.equal(seen.auth, 'Bearer test-key-not-real')
assert.equal(seen.body.model, 'deepseek-chat')
console.log('PASS success path + endpoint/auth/model')

console.log('LLM TESTS PASS')
