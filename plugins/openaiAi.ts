/**
 * OpenAI / ChatGPT — chat + vision + image edit for Preferred Wardrobe design desk.
 */
import { loadEnv } from 'vite'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export type OpenAiInlineImage = {
  mimeType: string
  data: string
}

let runtimeOpenAiKey = ''

/** Vision + chat model built for matching photos to catalog entries */
export const DEFAULT_OPENAI_CHAT_MODEL = 'gpt-6.1-terra'
/** Precision image editing model for keeping the customer's real room */
export const DEFAULT_OPENAI_IMAGE_MODEL = 'gpt-image-2.6-sunburst'
export const FALLBACK_OPENAI_IMAGE_MODEL = 'gpt-image-2.6-flare'

const KEY_STORE_PATH = resolve(process.cwd(), 'data/openai-key.json')
const OPENAI_BASE = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')

function readPersistedOpenAiKey(): string {
  try {
    if (!existsSync(KEY_STORE_PATH)) return ''
    const raw = JSON.parse(readFileSync(KEY_STORE_PATH, 'utf8')) as {
      openaiApiKey?: string
    }
    return (raw.openaiApiKey || '').trim()
  } catch {
    return ''
  }
}

function persistOpenAiKey(key: string) {
  try {
    mkdirSync(dirname(KEY_STORE_PATH), { recursive: true })
    writeFileSync(
      KEY_STORE_PATH,
      JSON.stringify(
        { openaiApiKey: key, updatedAt: new Date().toISOString() },
        null,
        2,
      ),
      'utf8',
    )
  } catch {
    /* non-fatal */
  }
}

export function hydrateOpenAiEnv(mode = 'development') {
  try {
    const env = loadEnv(mode, process.cwd(), '')
    for (const [key, value] of Object.entries(env)) {
      if (value != null && value !== '' && !process.env[key]) {
        process.env[key] = value
      }
    }
  } catch {
    /* fall through */
  }

  if (!runtimeOpenAiKey) {
    runtimeOpenAiKey =
      process.env.OPENAI_API_KEY || readPersistedOpenAiKey() || ''
  }
}

export function getOpenAiKey() {
  return (
    runtimeOpenAiKey ||
    process.env.OPENAI_API_KEY ||
    readPersistedOpenAiKey() ||
    ''
  )
}

export function setOpenAiKey(key: string) {
  runtimeOpenAiKey = key.trim()
  process.env.OPENAI_API_KEY = runtimeOpenAiKey
  if (runtimeOpenAiKey) persistOpenAiKey(runtimeOpenAiKey)
}

export function openaiConfigured() {
  return Boolean(getOpenAiKey())
}

export function getOpenAiChatModel() {
  return process.env.OPENAI_CHAT_MODEL || DEFAULT_OPENAI_CHAT_MODEL
}

export function getOpenAiImageModel() {
  return process.env.OPENAI_IMAGE_MODEL || DEFAULT_OPENAI_IMAGE_MODEL
}

function dataUrlFromInline(img: OpenAiInlineImage) {
  return `data:${img.mimeType};base64,${img.data}`
}

type OpenAiError = { error?: { message?: string; code?: string } }

class OpenAiRequestError extends Error {
  status: number
  code: string
  constructor(message: string, status: number, code: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function openaiPost<T>(path: string, body: unknown, timeoutMs = 180_000): Promise<T> {
  const key = getOpenAiKey()
  if (!key) throw new Error('OPENAI_API_KEY is not set')
  const res = await fetch(`${OPENAI_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await res.text()
  let json: (T & OpenAiError) | null = null
  try {
    json = JSON.parse(text) as T & OpenAiError
  } catch {
    json = null
  }
  if (!res.ok || !json) {
    const code = json?.error?.code || ''
    const message = json?.error?.message || `OpenAI request failed (${res.status})`
    throw new OpenAiRequestError(
      code === 'insufficient_quota' ? `insufficient_quota: ${message}` : message,
      res.status,
      code,
    )
  }
  return json
}

/** Check a pasted key with OpenAI before saving it. */
export async function verifyOpenAiKey(key: string): Promise<{ ok: boolean; error?: string }> {
  if (!/^sk-[A-Za-z0-9_-]{20,}$/.test(key)) {
    return {
      ok: false,
      error: 'This is not an OpenAI secret key. Create one at platform.openai.com/api-keys — it starts with sk-.',
    }
  }
  try {
    const res = await fetch(`${OPENAI_BASE}/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 401) {
      return { ok: false, error: 'OpenAI rejected this key. Create a new secret key and paste it again.' }
    }
    return { ok: true }
  } catch {
    // Network hiccup: keep the key so the owner is not blocked.
    return { ok: true }
  }
}

/** ChatGPT text (+ optional vision images) */
export async function openaiChat(opts: {
  system: string
  prompt: string
  model?: string
  history?: Array<{ role: 'user' | 'assistant'; text: string }>
  images?: OpenAiInlineImage[]
  json?: boolean
  maxTokens?: number
}): Promise<{ reply: string; model: string }> {
  const model = opts.model || getOpenAiChatModel()

  type ContentPart =
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string } }

  const messages: Array<{
    role: 'system' | 'user' | 'assistant'
    content: string | ContentPart[]
  }> = [{ role: 'system', content: opts.system.slice(0, 120_000) }]

  for (const h of (opts.history ?? []).filter((x) => x.text?.trim()).slice(-16)) {
    messages.push({
      role: h.role === 'assistant' ? 'assistant' : 'user',
      content: h.text.trim().slice(0, 1400),
    })
  }

  const prompt = opts.prompt.slice(0, 24_000)
  const images = opts.images ?? []
  messages.push({
    role: 'user',
    content: images.length
      ? [
          { type: 'text', text: prompt },
          ...images.map((img) => ({
            type: 'image_url' as const,
            image_url: { url: dataUrlFromInline(img) },
          })),
        ]
      : prompt,
  })

  const legacy = /^gpt-4/.test(model)
  const json = await openaiPost<{ choices?: Array<{ message?: { content?: string } }> }>(
    '/chat/completions',
    {
      model,
      messages,
      max_completion_tokens: opts.maxTokens ?? 4000,
      ...(legacy ? { temperature: 0.4 } : { reasoning_effort: 'low' }),
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    },
    90_000,
  )

  const reply = (json.choices?.[0]?.message?.content || '').trim()
  if (!reply) throw new Error('OpenAI returned an empty reply')
  return { reply, model }
}

/** Read pixel size from JPEG / PNG bytes so the render keeps the photo's framing. */
function imageDimensions(img: OpenAiInlineImage): { w: number; h: number } | null {
  const b = Buffer.from(img.data, 'base64')
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) {
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++
        continue
      }
      const marker = b[i + 1]!
      if (marker === 0xff) {
        i++
        continue
      }
      const len = b.readUInt16BE(i + 2)
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }
      }
      if (len < 2) break
      i += 2 + len
    }
  }
  return null
}

function outputSizeFor(img?: OpenAiInlineImage) {
  const dims = img ? imageDimensions(img) : null
  if (!dims || !dims.w || !dims.h) return '1536x1024'
  const ratio = Math.min(2, Math.max(0.5, dims.w / dims.h))
  const long = 1536
  const snap = (n: number) => Math.max(768, Math.round(n / 16) * 16)
  return ratio >= 1
    ? `${long}x${snap(long / ratio)}`
    : `${snap(long * ratio)}x${long}`
}

/** Edit the customer's room photo into an interior visualisation. */
export async function openaiInteriorLook(opts: {
  prompt: string
  images?: OpenAiInlineImage[]
  model?: string
}): Promise<{ dataUrl: string; model: string }> {
  const images = (opts.images ?? []).slice(0, 6)
  if (!images.length) throw new Error('A room photo is required to create a visualisation')

  const request = (model: string) =>
    openaiPost<{ data?: Array<{ b64_json?: string }> }>('/images/edits', {
      model,
      images: images.map((img) => ({ image_url: dataUrlFromInline(img) })),
      prompt: opts.prompt.slice(0, 12_000),
      size: outputSizeFor(images[0]),
      quality: process.env.OPENAI_IMAGE_QUALITY || 'medium',
      complexity: 'medium',
      output_format: 'jpeg',
      output_compression: 88,
    })

  let model = opts.model || getOpenAiImageModel()
  let json
  try {
    json = await request(model)
  } catch (err) {
    const missing =
      err instanceof OpenAiRequestError &&
      (err.code === 'model_not_found' || err.status === 404)
    if (!missing || model === FALLBACK_OPENAI_IMAGE_MODEL) throw err
    model = FALLBACK_OPENAI_IMAGE_MODEL
    json = await request(model)
  }

  const b64 = json.data?.[0]?.b64_json
  if (!b64) throw new Error('OpenAI returned no image')
  return { dataUrl: `data:image/jpeg;base64,${b64}`, model }
}
