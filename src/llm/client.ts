// Clean OpenAI-compatible LLM adapter for Desert Pulse / the studio.
// Works with DeepSeek, Hermes (via OpenRouter etc.), OpenRouter, or any
// endpoint exposing POST {baseUrl}/chat/completions.
//
// Configuration (see .env.example):
//   LLM_API_KEY / LLM_BASE_URL / LLM_MODEL          <- canonical names
//   VITE_LLM_API_KEY / VITE_LLM_BASE_URL / VITE_LLM_MODEL
// Vite only exposes VITE_-prefixed vars to browser code, so in the browser
// build the VITE_ mirrors are what actually get read. SECURITY: any key in
// a browser bundle is visible to anyone who downloads the page. Use this
// for local dev / personal builds only; for a public production deploy put
// a small server proxy in front and keep the key server-side.
//
// Contract: chat() NEVER throws to the UI. It returns the reply text, or
// null on not-configured / offline / timeout / HTTP / parse failure, so the
// caller can always fall back to the authored Ink lines.

export interface LlmConfig {
  apiKey: string
  baseUrl: string
  model: string
  timeoutMs?: number
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

type FetchFn = typeof fetch

function envConfig(): Partial<LlmConfig> {
  // import.meta.env exists under Vite; guard for Node tests / other bundlers.
  const env: Record<string, string | undefined> =
    (import.meta as any)?.env ?? {}
  return {
    apiKey: env.VITE_LLM_API_KEY || env.LLM_API_KEY || '',
    baseUrl: env.VITE_LLM_BASE_URL || env.LLM_BASE_URL || '',
    model: env.VITE_LLM_MODEL || env.LLM_MODEL || '',
  }
}

export function createLlmClient(
  config: Partial<LlmConfig> = {},
  fetchFn: FetchFn = (...args) => fetch(...args),
) {
  const cfg: LlmConfig = {
    apiKey: '',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    timeoutMs: 6000,
    ...envConfig(),
    ...config,
  }
  // Empty strings from unset env vars must not clobber defaults.
  if (!cfg.baseUrl) cfg.baseUrl = 'https://api.deepseek.com/v1'
  if (!cfg.model) cfg.model = 'deepseek-chat'
  cfg.baseUrl = cfg.baseUrl.replace(/\/+$/, '')

  const isConfigured = () => Boolean(cfg.apiKey && cfg.baseUrl && cfg.model)

  async function chat(messages: ChatMessage[]): Promise<string | null> {
    if (!isConfigured()) return null
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs)
    try {
      const res = await fetchFn(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          temperature: 0.8,
          max_tokens: 120,
        }),
        signal: controller.signal,
      })
      if (!res.ok) return null
      const data: any = await res.json()
      const text = data?.choices?.[0]?.message?.content
      return typeof text === 'string' && text.trim() ? text.trim() : null
    } catch {
      return null // offline, timeout/abort, DNS, parse error -> fallback
    } finally {
      clearTimeout(timer)
    }
  }

  return { isConfigured, chat, config: { baseUrl: cfg.baseUrl, model: cfg.model } }
}

export const llm = createLlmClient()

export interface ObeliskContext {
  beaconsLit: number
  choice1?: string
  choice2?: string
}

/** Authored fallback whisper (Ink remains authoritative for choices/endings). */
export function fallbackWhisper(ctx: ObeliskContext): string {
  if (ctx.choice1 === 'moon') return '🌙 همس المسلة: بئر القمر بيردّد اسمك في المية الساكنة…'
  if (ctx.choice1 === 'sun') return '☀️ همس المسلة: بوابة الشمس سخنة، والنبض بيقرب من قلبك…'
  return `🗿 همس المسلة: ${ctx.beaconsLit} إشارات صاحية، والصحراء سامعة خطواتك يا بطل.`
}

/**
 * Ask the LLM for a short in-character obelisk whisper.
 * Returns the fallback line immediately-shaped result on any failure —
 * callers show fallbackWhisper() first, then swap in this if it differs.
 */
export async function obeliskWhisper(
  ctx: ObeliskContext,
  client = llm,
): Promise<string> {
  const fallback = fallbackWhisper(ctx)
  if (!client.isConfigured()) return fallback
  const text = await client.chat([
    {
      role: 'system',
      content:
        'أنت مسلة قديمة في صحراء أطلال إشارات، بتتكلم عربي مصري بسيط ودافي. رد بجملة أو جملتين قصيرين بس، من غير شرح ومن غير ما تغيّر أحداث اللعبة أو اختياراتها.',
    },
    {
      role: 'user',
      content: `اللاعب شغّل ${ctx.beaconsLit} من 3 إشارات.${ctx.choice1 ? ` اختياره الأول: ${ctx.choice1}.` : ''} اهمس له بجملة تشجيع غامضة.`,
    },
  ])
  return text ?? fallback
}
