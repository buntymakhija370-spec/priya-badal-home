import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import './AiAdminPage.css'

type AdminSub = {
  id: string
  code: string
  planId: string
  planName: string
  priceLabel: string
  active: boolean
  period: string
  used: { visualise: number; chat: number; carcass: number }
  limits: { visualise: number; chat: number; carcass: number }
  remaining: { visualise: number; chat: number; carcass: number }
  name?: string | null
  phone?: string | null
  note?: string | null
  createdAt: string
}

type DesignOrder = {
  id: string
  createdAt: string
  name: string
  email: string
  phone: string
  city: string
  callTime: string
  notes: string
  brief: string
}

export function AiAdminPage() {
  const [pin, setPin] = useState('')
  const [authedPin, setAuthedPin] = useState<string | null>(null)
  const [subscribers, setSubscribers] = useState<AdminSub[]>([])
  const [falConfigured, setFalConfigured] = useState(false)
  const [openaiConfigured, setOpenaiConfigured] = useState(false)
  const [provider, setProvider] = useState<string>('none')
  const [planId, setPlanId] = useState('starter')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [createdCode, setCreatedCode] = useState<string | null>(null)
  const [falKey, setFalKey] = useState('')
  const [openaiKey, setOpenaiKey] = useState('')
  const [orders, setOrders] = useState<DesignOrder[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function adminFetch(path: string, init?: RequestInit) {
    const headers = {
      'Content-Type': 'application/json',
      'X-AI-Admin': authedPin || pin,
      ...(init?.headers || {}),
    }
    return fetch(path, { ...init, headers })
  }

  async function loadList(usePin = authedPin || pin) {
    const res = await fetch('/api/ai-admin', {
      headers: { 'X-AI-Admin': usePin },
    })
    const data = (await res.json()) as {
      subscribers?: AdminSub[]
      falConfigured?: boolean
      openaiConfigured?: boolean
      provider?: string
      designOrders?: DesignOrder[]
      error?: string
    }
    if (!res.ok) throw new Error(data.error || 'Admin login failed')
    setOrders(data.designOrders || [])
    setSubscribers(data.subscribers || [])
    setFalConfigured(Boolean(data.falConfigured))
    setOpenaiConfigured(Boolean(data.openaiConfigured))
    setProvider(data.provider || 'none')
    setAuthedPin(usePin)
  }

  async function onLogin(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      await loadList(pin)
      setMsg('Admin unlocked.')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Login failed')
      setAuthedPin(null)
    } finally {
      setBusy(false)
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    if (!authedPin) return
    setBusy(true)
    setMsg(null)
    setCreatedCode(null)
    try {
      const res = await adminFetch('/api/ai-admin', {
        method: 'POST',
        body: JSON.stringify({
          adminPin: authedPin,
          action: 'create',
          planId,
          name,
          phone,
          note,
        }),
      })
      const data = (await res.json()) as {
        code?: string
        subscribers?: AdminSub[]
        error?: string
      }
      if (!res.ok) throw new Error(data.error || 'Create failed')
      setCreatedCode(data.code || null)
      setSubscribers(data.subscribers || [])
      setName('')
      setPhone('')
      setNote('')
      setMsg('Access code created. Send it to the customer on WhatsApp.')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Create failed')
    } finally {
      setBusy(false)
    }
  }

  async function toggleActive(code: string, active: boolean) {
    if (!authedPin) return
    const res = await adminFetch('/api/ai-admin', {
      method: 'POST',
      body: JSON.stringify({
        adminPin: authedPin,
        action: 'set-active',
        code,
        active,
      }),
    })
    const data = (await res.json()) as { subscribers?: AdminSub[]; error?: string }
    if (!res.ok) {
      setMsg(data.error || 'Update failed')
      return
    }
    setSubscribers(data.subscribers || [])
  }

  async function onSetFal(e: FormEvent) {
    e.preventDefault()
    if (!authedPin) return
    setBusy(true)
    try {
      const res = await adminFetch('/api/ai-admin', {
        method: 'POST',
        body: JSON.stringify({
          adminPin: authedPin,
          action: 'set-fal-key',
          falKey,
        }),
      })
      const data = (await res.json()) as { error?: string; falConfigured?: boolean }
      if (!res.ok) throw new Error(data.error || 'Could not set Fal key')
      setFalConfigured(Boolean(data.falConfigured))
      setFalKey('')
      setMsg('Fal.ai key saved on server (not shown to customers).')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Fal key update failed')
    } finally {
      setBusy(false)
    }
  }

  async function onSetOpenAi(e: FormEvent) {
    e.preventDefault()
    if (!authedPin) return
    setBusy(true)
    try {
      const res = await adminFetch('/api/ai-admin', {
        method: 'POST',
        body: JSON.stringify({
          adminPin: authedPin,
          action: 'set-openai-key',
          openaiKey,
        }),
      })
      const data = (await res.json()) as {
        error?: string
        openaiConfigured?: boolean
        provider?: string
        falConfigured?: boolean
      }
      if (!res.ok) throw new Error(data.error || 'Could not set OpenAI key')
      setOpenaiConfigured(Boolean(data.openaiConfigured))
      setFalConfigured(Boolean(data.falConfigured))
      setProvider(data.provider || 'openai')
      setOpenaiKey('')
      setMsg('ChatGPT / OpenAI key saved on server (not shown to customers).')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'OpenAI key update failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="ai-admin page-pad">
      <header>
        <p className="eyebrow">Owner only</p>
        <h1>AI subscriber admin</h1>
        <p>
          Connect your AI key, review order requests, and issue access codes. Customers never see your key. Default admin PIN is in server env <code>AI_ADMIN_PIN</code>.
        </p>
      </header>

      {!authedPin ? (
        <form className="ai-admin__card" onSubmit={onLogin}>
          <label>
            <span>Admin PIN</span>
            <input
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              required
            />
          </label>
          <button className="btn btn--dark" type="submit" disabled={busy}>
            {busy ? 'Checking…' : 'Open admin'}
          </button>
        </form>
      ) : (
        <>
          <section className="ai-admin__card">
            <h2>ChatGPT / OpenAI key (preferred)</h2>
            <p>
              Status:{' '}
              {openaiConfigured ? `Connected · active provider: ${provider}` : 'Not connected'}
            </p>
            <form onSubmit={onSetOpenAi} className="ai-admin__form">
              <label>
                <span>Set / replace OpenAI API key</span>
                <input
                  type="password"
                  value={openaiKey}
                  onChange={(e) => setOpenaiKey(e.target.value)}
                  placeholder="sk-…"
                  autoComplete="off"
                />
              </label>
              <button className="btn btn--dark" type="submit" disabled={busy || !openaiKey}>
                Save ChatGPT key
              </button>
            </form>
            <p className="ai-admin__hint">
              Create a key + add credits at{' '}
              <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
                platform.openai.com/api-keys
              </a>
              . Billing:{' '}
              <a
                href="https://platform.openai.com/settings/organization/billing"
                target="_blank"
                rel="noreferrer"
              >
                OpenAI billing
              </a>
              . Never paste the key in chat — only here.
            </p>
          </section>

          <section className="ai-admin__card">
            <h2>Order requests ({orders.length})</h2>
            <div className="ai-admin__list">
              {orders.map((o) => (
                <article key={o.id} className="ai-admin__sub">
                  <p>
                    <strong>{o.id}</strong> · {o.name} ·{' '}
                    <a href={`tel:${o.phone}`}>{o.phone}</a> ·{' '}
                    <a href={`https://wa.me/${o.phone.replace(/^\+/, '').replace(/^(\d{10})$/, '91$1')}`} target="_blank" rel="noreferrer">
                      WhatsApp
                    </a>
                  </p>
                  <p>
                    {[o.email, o.city, o.callTime, new Date(o.createdAt).toLocaleString('en-IN')].filter(Boolean).join(' · ')}
                  </p>
                  {o.brief ? <p style={{ whiteSpace: 'pre-wrap' }}>{o.brief}</p> : null}
                  {o.notes ? <p>Notes: {o.notes}</p> : null}
                </article>
              ))}
              {orders.length === 0 ? <p>No order requests yet.</p> : null}
            </div>
          </section>

          <section className="ai-admin__card">
            <h2>Server Fal.ai key (optional backup)</h2>
            <p>Status: {falConfigured ? 'Connected' : 'Not connected'}</p>
            <form onSubmit={onSetFal} className="ai-admin__form">
              <label>
                <span>Set / replace Fal API key</span>
                <input
                  type="password"
                  value={falKey}
                  onChange={(e) => setFalKey(e.target.value)}
                  placeholder="fal-…"
                  autoComplete="off"
                />
              </label>
              <button className="btn btn--dark" type="submit" disabled={busy || !falKey}>
                Save Fal key
              </button>
            </form>
            <p className="ai-admin__hint">
              Optional backup if OpenAI is down. Customers never see this key.
            </p>
          </section>

          <section className="ai-admin__card">
            <h2>Create access code</h2>
            <form onSubmit={onCreate} className="ai-admin__form">
              <label>
                <span>Plan</span>
                <select value={planId} onChange={(e) => setPlanId(e.target.value)}>
                  <option value="starter">Starter · ₹375 · 15 images (₹25 each)</option>
                  <option value="pro">Pro · ₹1,500 · 60 images (₹25 each)</option>
                </select>
              </label>
              <label>
                <span>Customer name (optional)</span>
                <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label>
                <span>WhatsApp number (optional)</span>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </label>
              <label>
                <span>Note</span>
                <input value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <button className="btn btn--dark" type="submit" disabled={busy}>
                Create code
              </button>
            </form>
            {createdCode ? (
              <p className="ai-admin__code">
                New code: <strong>{createdCode}</strong>
              </p>
            ) : null}
          </section>

          <section className="ai-admin__card">
            <h2>Subscribers ({subscribers.length})</h2>
            <div className="ai-admin__list">
              {subscribers.map((s) => (
                <article key={s.id} className="ai-admin__sub">
                  <p>
                    <strong>{s.code}</strong> · {s.planName} · {s.active ? 'active' : 'paused'}
                  </p>
                  <p>
                    {s.name || '—'} {s.phone ? `· ${s.phone}` : ''}
                  </p>
                  <p>
                    Used {s.used.visualise}/{s.limits.visualise} visualise · {s.used.chat}/
                    {s.limits.chat} chat · {s.used.carcass}/{s.limits.carcass} carcass · {s.period}
                  </p>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void toggleActive(s.code, !s.active)}
                  >
                    {s.active ? 'Pause' : 'Activate'}
                  </button>
                </article>
              ))}
              {subscribers.length === 0 ? <p>No subscribers yet.</p> : null}
            </div>
          </section>
        </>
      )}

      {msg ? <p className="ai-admin__msg">{msg}</p> : null}
      <p className="ai-admin__back">
        <Link to="/ai">← AI subscribe page</Link>
      </p>
    </main>
  )
}
