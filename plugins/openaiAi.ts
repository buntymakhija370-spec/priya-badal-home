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

export const DEFAULT_OPENAI_CHAT_MODEL = 'gpt-4o-mini'
export const DEFAULT_OPENAI_IMAGE_MODEL = 'gpt-image-1'

const KEY_STORE_PATH = resolve(process.cwd(), 'data/openai-key.json')
const OPENAI_BASE = 'https://api.openai.com/v1'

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

/** ChatGPT text (+ optional vision images) */
export async function openaiChat(opts: {
  system: string
  prompt: string
  model?: string
  history?: Array<{ role: 'user' | 'assistant'; text: string }>
  images?: OpenAiInlineImage[]
}): Promise<{ reply: string; model: string }> {
  const key = getOpenAiKey()
  if (!key) throw new Error('OPENAI_API_KEY is not set')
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

  const userParts: ContentPart[] = [
    ...(opts.images ?? []).map((img) => ({
      type: 'image_url' as const,
      image_url: { url: dataUrlFromInline(img) },
    })),
    { type: 'text', text: opts.prompt.slice(0, 24_000) },
  ]

  messages.push({
    role: 'user',
    content: userParts.length === 1 ? opts.prompt.slice(0, 24_000) : userParts,
  })

  const res = await fetch(`${OPENAI_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.4,
      max_tokens: 1100,
    }),
  })

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
    error?: { message?: string }
  }

  if (!res.ok) {
    throw new Error(json.error?.message || `OpenAI chat failed (${res.status})`)
  }

  const reply = (json.choices?.[0]?.message?.content || '').trim()
  if (!reply) throw new Error('OpenAI returned an empty reply')
  return { reply, model }
}

/**
 * Generate / edit an interior look with gpt-image-1 (free design consult path).
 * Falls back to prompt-only generation if multipart edit is unavailable.
 */
export async function openaiInteriorLook(opts: {
  prompt: string
  images?: OpenAiInlineImage[]
  model?: string
}): Promise<{ dataUrl: string; model: string }> {
  const key = getOpenAiKey()
  if (!key) throw new Error('OPENAI_API_KEY is not set')
  const model = opts.model || getOpenAiImageModel()

  // Prefer image edits when we have a room photo
  if (opts.images?.length) {
    const form = new FormData()
    form.append('model', model)
    form.append('prompt', opts.prompt.slice(0, 3000))
    form.append('size', '1024x1024')
    form.append('quality', 'medium')

    for (let i = 0; i < Math.min(opts.images.length, 4); i++) {
      const img = opts.images[i]!
      const bytes = Buffer.from(img.data, 'base64')
      const ext = img.mimeType.includes('png') ? 'png' : 'jpg'
      const blob = new Blob([bytes], { type: img.mimeType || 'image/jpeg' })
      form.append('image[]', blob, `ref-${i}.${ext}`)
    }

    const res = await fetch(`${OPENAI_BASE}/images/edits`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    })

    const json = (await res.json()) as {
      data?: Array<{ b64_json?: string; url?: string }>
      error?: { message?: string }
    }

    if (res.ok) {
      const b64 = json.data?.[0]?.b64_json
      if (b64) {
        return { dataUrl: `data:image/png;base64,${b64}`, model }
      }
      if (json.data?.[0]?.url) {
        const imgRes = await fetch(json.data[0].url)
        const buf = Buffer.from(await imgRes.arrayBuffer())
        return {
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
          model,
        }
      }
    }

    // If edits endpoint rejects, fall through to generations with rich prompt
    if (!/generat/i.test(json.error?.message || '')) {
      // continue to generations below with notes
    }
  }

  const genRes = await fetch(`${OPENAI_BASE}/images/generations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      prompt: opts.prompt.slice(0, 3000),
      size: '1024x1024',
      quality: 'medium',
    }),
  })

  const genJson = (await genRes.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>
    error?: { message?: string }
  }

  if (!genRes.ok) {
    throw new Error(
      genJson.error?.message || `OpenAI image failed (${genRes.status})`,
    )
  }

  const b64 = genJson.data?.[0]?.b64_json
  if (b64) return { dataUrl: `data:image/png;base64,${b64}`, model }

  if (genJson.data?.[0]?.url) {
    const imgRes = await fetch(genJson.data[0].url)
    const buf = Buffer.from(await imgRes.arrayBuffer())
    return {
      dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
      model,
    }
  }

  throw new Error('OpenAI returned no image')
}
