import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DimensionSketch } from '../components/DimensionSketch'
import { useCurrency } from '../hooks/useCurrency'
import type { Product } from '../data/catalog'
import { loadDesignLead, saveDesignLead, type DesignLead } from '../lib/designConsult'
import {
  STUDIO_ROOMS,
  STUDIO_STYLES,
  categoryName,
  fitItem,
  isFixedPiece,
  formatRange,
  itemPrice,
  planSpace,
  renderSpace,
  saveOrderDraft,
  sizeLabel,
  studioCatalog,
  studioChat,
  studioLimits,
  studioStatus,
  type StudioItem,
  type StudioMode,
  type StudioPlan,
} from '../lib/interiorStudio'
import { getAllProducts } from '../lib/products'
import { fileToDataUrl } from '../lib/visualise'
import './DesignConsultPage.css'
import './InteriorStudioPage.css'

type Msg = { id: number; role: 'user' | 'assistant'; text: string; change?: string }

type Snapshot = {
  mode: StudioMode
  room: string
  style: string
  wallWidth: string
  notes: string
  photo: string | null
  plan: StudioPlan | null
  render: string | null
  overview: string | null
  messages: Msg[]
}
let snapshot: Snapshot | null = null

export function InteriorStudioPage() {
  useCurrency()
  const navigate = useNavigate()
  const products = useMemo(() => getAllProducts(), [])
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])

  const [lead, setLead] = useState<DesignLead | null>(() => loadDesignLead())
  const [form, setForm] = useState({ name: '', email: '', phone: '' })
  const [leadError, setLeadError] = useState<string | null>(null)

  const [aiOn, setAiOn] = useState<boolean | null>(null)
  const [mode, setMode] = useState<StudioMode>(snapshot?.mode ?? 'empty')
  const [room, setRoom] = useState(snapshot?.room ?? STUDIO_ROOMS[0]!)
  const [style, setStyle] = useState(snapshot?.style ?? STUDIO_STYLES[0]!)
  const [wallWidth, setWallWidth] = useState(snapshot?.wallWidth ?? '')
  const [notes, setNotes] = useState(snapshot?.notes ?? '')

  const [photo, setPhoto] = useState<string | null>(snapshot?.photo ?? null)
  const [plan, setPlan] = useState<StudioPlan | null>(snapshot?.plan ?? null)
  const [render, setRender] = useState<string | null>(snapshot?.render ?? null)
  const [overview, setOverview] = useState<string | null>(snapshot?.overview ?? null)
  const [view, setView] = useState<'after' | 'before' | 'overview'>(snapshot?.render ? 'after' : 'before')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [messages, setMessages] = useState<Msg[]>(snapshot?.messages ?? [])
  const [composer, setComposer] = useState('')
  const [chatting, setChatting] = useState(false)
  const threadRef = useRef<HTMLDivElement>(null)
  const msgId = useRef(snapshot?.messages.at(-1)?.id ?? 0)

  useEffect(() => {
    snapshot = { mode, room, style, wallWidth, notes, photo, plan, render, overview, messages }
  }, [mode, room, style, wallWidth, notes, photo, plan, render, overview, messages])

  useEffect(() => {
    void studioStatus().then(setAiOn)
  }, [])

  useEffect(() => {
    const el = threadRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, chatting])

  const lines = useMemo(() => {
    if (!plan) return []
    return plan.items.flatMap((item) => {
      const product = byId.get(item.productId)
      return product ? [{ item, product, price: itemPrice(product, item) }] : []
    })
  }, [plan, byId])
  const total = lines.reduce((sum, l) => sum + l.price, 0)

  function onLead(e: FormEvent) {
    e.preventDefault()
    const name = form.name.trim()
    const email = form.email.trim()
    const phone = form.phone.replace(/[\s-]/g, '')
    if (name.length < 2) return setLeadError('Please enter your name.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setLeadError('Please enter a valid email.')
    if (!/^\+?\d{10,13}$/.test(phone)) return setLeadError('Please enter a valid mobile number (10–13 digits).')
    setLeadError(null)
    setLead(saveDesignLead({ name, email, phone }))
  }

  function pairs(p: StudioPlan) {
    return p.items.flatMap((item) => {
      const product = byId.get(item.productId)
      return product ? [{ product, item }] : []
    })
  }

  async function makeRender(src: string, p: StudioPlan, kind: 'photo' | 'overview' = 'photo', change?: string) {
    setBusy(kind === 'overview' ? 'Creating your 3D overview…' : change ? 'Updating your design…' : 'Creating your 3D visualisation…')
    setError(null)
    try {
      const image = await renderSpace({ photo: src, plan: p, products: pairs(p), view: kind, change })
      if (kind === 'overview') {
        setOverview(image)
        setView('overview')
      } else {
        setRender(image)
        setView('after')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the visualisation.')
    } finally {
      setBusy(null)
    }
  }

  async function design(src: string) {
    setPlan(null)
    setRender(null)
    setOverview(null)
    setMessages([])
    setError(null)
    setView('before')
    setBusy('Studying your space and planning the design…')
    let next: StudioPlan
    try {
      const raw = await planSpace({
        photo: src,
        mode,
        room,
        style,
        notes,
        wallWidthFt: Number(wallWidth) || undefined,
        products,
      })
      next = {
        ...raw,
        items: raw.items.flatMap((i) => {
          const product = byId.get(i.productId)
          return product ? [fitItem(i, product)] : []
        }),
      }
      setPlan(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read this photo.')
      setBusy(null)
      return
    }
    await makeRender(src, next)
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Please choose a JPG or PNG photo.')
      return
    }
    try {
      const url = await fileToDataUrl(file, 1600, 0.88)
      setPhoto(url)
      if (aiOn) await design(url)
      else {
        setView('before')
        setError('The design AI is not connected yet. You can still send your request to our team.')
      }
    } catch {
      setError('Could not open that photo. Please try another one.')
    }
  }

  function updateItem(index: number, patch: Partial<StudioItem>) {
    setPlan((p) => {
      if (!p) return p
      return {
        ...p,
        items: p.items.map((it, i) => {
          if (i !== index) return it
          const merged = { ...it, ...patch }
          const product = byId.get(merged.productId)
          return product ? fitItem(merged, product) : merged
        }),
      }
    })
  }

  function removeItem(index: number) {
    setPlan((p) => (p ? { ...p, items: p.items.filter((_, i) => i !== index) } : p))
  }

  function addItem(id: string) {
    const product = byId.get(id)
    if (!product) return
    const l = studioLimits(product)
    setPlan((p) =>
      p && p.items.length < 6
        ? {
            ...p,
            items: [
              ...p.items,
              fitItem(
                { productId: id, placement: 'Where it fits best', reason: '', widthFt: l.defaultWidth, heightFt: l.defaultHeight, depthFt: l.defaultDepth },
                product,
              ),
            ],
          }
        : p,
    )
  }

  function context() {
    if (!plan) return ''
    return [
      `Project: ${plan.mode === 'renovate' ? 'Renovation' : 'Empty space'} · ${plan.room}`,
      `Space: about ${plan.spaceWidthFt} × ${plan.spaceLengthFt} ft, ceiling ${plan.ceilingFt} ft`,
      `Style: ${plan.style}. Palette: ${plan.palette.join(', ')}. Materials: ${plan.materials.join(', ')}`,
      plan.summary,
      ...lines.map((l) => `${l.product.name}: ${sizeLabel(l.item)} at ${l.item.placement}. Tentative ${formatRange(l.price, true)}`),
      total ? `Tentative total: ${formatRange(total, true)}` : '',
    ].join('\n')
  }

  async function onChat(e: FormEvent) {
    e.preventDefault()
    const text = composer.trim()
    if (!text || chatting) return
    const history = messages.map(({ role, text: t }) => ({ role, text: t }))
    setMessages((m) => [...m, { id: ++msgId.current, role: 'user', text }])
    setComposer('')
    setChatting(true)
    try {
      const res = await studioChat({ message: text, context: context(), history })
      setMessages((m) => [...m, { id: ++msgId.current, role: 'assistant', text: res.reply, change: res.change }])
    } catch (err) {
      setMessages((m) => [
        ...m,
        { id: ++msgId.current, role: 'assistant', text: err instanceof Error ? err.message : 'Please try again.' },
      ])
    } finally {
      setChatting(false)
    }
  }

  function confirmOrder() {
    saveOrderDraft(
      {
        source: '/interior-ai',
        title: plan
          ? `${plan.mode === 'renovate' ? 'Renovation' : 'New interior'} · ${plan.room}`
          : `${mode === 'renovate' ? 'Renovation' : 'New interior'} request`,
        summary: plan?.summary || notes,
        lines: lines.map((l) => ({
          name: l.product.name,
          size: sizeLabel(l.item),
          range: formatRange(l.price, true),
          productId: l.product.id,
        })),
        total: total ? formatRange(total, true) : '',
        details: plan
          ? [
              `Space: about ${plan.spaceWidthFt} × ${plan.spaceLengthFt} ft, ceiling ${plan.ceilingFt} ft`,
              plan.style ? `Style: ${plan.style}` : '',
              plan.materials.length ? `Materials: ${plan.materials.join(', ')}` : '',
            ].filter(Boolean)
          : [],
      },
      render || photo,
    )
    navigate('/confirm-order')
  }

  if (!lead) {
    return (
      <main className="dc">
        <section className="dc-gate">
          <div className="dc-gate__glow" aria-hidden="true" />
          <div className="dc-gate__card">
            <p className="dc-gate__eyebrow">Free · AI Interior Studio</p>
            <h1>See your space redesigned in minutes</h1>
            <p className="dc-gate__lede">
              Upload one photo of an empty room or a space you want to renovate. Our AI suggests the
              design, shows a 3D view with dimensions, and gives a tentative price.
            </p>
            <form className="dc-gate__form" onSubmit={onLead}>
              <label>
                Name
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" required />
              </label>
              <label>
                Email
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" required />
              </label>
              <label>
                Mobile / WhatsApp
                <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" required />
              </label>
              {leadError ? <p className="dc-gate__error">{leadError}</p> : null}
              <button type="submit" className="dc-btn dc-btn--primary">
                Start designing
              </button>
            </form>
            <p className="dc-gate__fine">Free to use. Our team confirms the final price and your order personally.</p>
          </div>
        </section>
      </main>
    )
  }

  const shown = view === 'overview' ? overview : view === 'after' ? render || photo : photo
  const addable = studioCatalog(products, room).filter((c) => !plan?.items.some((i) => i.productId === c.id))

  return (
    <main className="dc dc--board">
      <header className="dc-top">
        <div>
          <p className="dc-top__eyebrow">AI Interior Studio</p>
          <h1>Design your space</h1>
          <p className="dc-top__sub">
            Hi {lead.name.split(' ')[0]} · {aiOn ? 'AI designer is ready' : aiOn === false ? 'AI designer is offline' : 'Connecting…'}
          </p>
        </div>
        <button type="button" className="dc-btn dc-btn--primary" onClick={confirmOrder}>
          {plan ? 'Confirm order' : 'Talk to our team'}
        </button>
      </header>

      <div className="dc-layout">
        <div className="is-main">
          <section className="is-card">
            <h2>1. Tell us about your space</h2>
            <div className="is-modes" role="group" aria-label="Project type">
              <button type="button" className={mode === 'empty' ? 'is-on' : ''} aria-pressed={mode === 'empty'} onClick={() => setMode('empty')}>
                <strong>Empty space</strong>
                <span>Furnish a bare room or wall</span>
              </button>
              <button type="button" className={mode === 'renovate' ? 'is-on' : ''} aria-pressed={mode === 'renovate'} onClick={() => setMode('renovate')}>
                <strong>Renovate</strong>
                <span>Replace or refresh what is there</span>
              </button>
            </div>
            <div className="is-fields">
              <label>
                Room
                <select value={room} onChange={(e) => setRoom(e.target.value)}>
                  {STUDIO_ROOMS.map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
              <label>
                Style
                <select value={style} onChange={(e) => setStyle(e.target.value)}>
                  {STUDIO_STYLES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
              <label>
                Main wall width (ft, optional)
                <input type="number" min={3} max={40} step={0.5} value={wallWidth} onChange={(e) => setWallWidth(e.target.value)} placeholder="e.g. 10" />
              </label>
              <label className="is-fields__wide">
                Anything you want? (optional)
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. more storage, light colours, TV unit" />
              </label>
            </div>
            <div className="is-actions">
              <label className={`dc-btn dc-btn--primary is-upload ${busy ? 'is-disabled' : ''}`}>
                {photo ? 'Upload another photo' : 'Upload photo of your space'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={Boolean(busy)}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    void onFile(f)
                  }}
                />
              </label>
              {photo && aiOn ? (
                <button type="button" className="dc-btn is-btn-ghost" disabled={Boolean(busy)} onClick={() => void design(photo)}>
                  Redesign with these choices
                </button>
              ) : null}
            </div>
            {error ? <p className="dc-status" role="alert">{error}</p> : null}
          </section>

          {photo ? (
            <section className="is-card">
              <div className="is-head">
                <h2>2. Your new space</h2>
                <div className="is-tabs">
                  {render ? <button type="button" className={view === 'after' ? 'is-on' : ''} onClick={() => setView('after')}>After</button> : null}
                  <button type="button" className={view === 'before' ? 'is-on' : ''} onClick={() => setView('before')}>Before</button>
                  {overview ? <button type="button" className={view === 'overview' ? 'is-on' : ''} onClick={() => setView('overview')}>3D overview</button> : null}
                </div>
              </div>
              <div className="is-stage">
                {shown ? <img src={shown} alt={view === 'before' ? 'Your space before' : 'AI design of your space'} /> : null}
                {busy ? (
                  <div className="is-stage__busy" role="status">
                    <span className="is-spinner" aria-hidden="true" />
                    <p>{busy}</p>
                    <small>This can take up to a minute.</small>
                  </div>
                ) : null}
              </div>
              {plan ? (
                <div className="is-actions">
                  <button type="button" className="dc-btn is-btn-ghost" disabled={Boolean(busy)} onClick={() => void makeRender(photo, plan)}>
                    {render ? 'Refresh design' : 'Create visualisation'}
                  </button>
                  <button type="button" className="dc-btn is-btn-ghost" disabled={Boolean(busy)} onClick={() => void makeRender(render || photo, plan, 'overview')}>
                    {overview ? 'Refresh 3D overview' : 'Show 3D overview'}
                  </button>
                  {render ? (
                    <a className="dc-btn is-btn-ghost" href={shown || render} download="priyabadal-design.jpg">
                      Download
                    </a>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {plan ? (
            <>
              <section className="is-card">
                <h2>3. AI suggestions for your {plan.room.toLowerCase()}</h2>
                {plan.existing ? <p className="is-muted">{plan.existing}</p> : null}
                <p>{plan.summary}</p>
                <div className="is-tags">
                  {[plan.style, ...plan.palette, ...plan.materials].filter(Boolean).map((t, i) => <span key={`${t}-${i}`}>{t}</span>)}
                </div>
                {plan.suggestions.length ? (
                  <ul className="is-list">
                    {plan.suggestions.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                ) : null}
              </section>

              <section className="is-card">
                <h2>4. Dimensions</h2>
                <p className="is-muted">
                  Approximate sizes read from your photo. Edit any size in the Tentative price panel and the sketch and price update.
                </p>
                <DimensionSketch
                  width={plan.spaceWidthFt}
                  length={plan.spaceLengthFt}
                  ceiling={plan.ceilingFt}
                  blocks={lines.map((l) => ({ label: l.product.name, w: l.item.widthFt, h: l.item.heightFt, d: l.item.depthFt }))}
                />
                <ol className="is-legend">
                  {lines.map((l) => (
                    <li key={l.product.id}>
                      <strong>{l.product.name}</strong> · {sizeLabel(l.item)} (W × H × D)
                      {l.item.placement ? <span> · {l.item.placement}</span> : null}
                    </li>
                  ))}
                </ol>
              </section>

              <section className="is-card">
                <h2>5. Ask the AI designer</h2>
                <div className="is-thread" ref={threadRef}>
                  {messages.length === 0 ? <p className="is-muted">Ask about materials, colours or layout, or say “make the shutters walnut”.</p> : null}
                  {messages.map((m) => (
                    <div key={m.id} className={`dc-bubble dc-bubble--${m.role === 'user' ? 'user' : 'ai'} is-msg`}>
                      {m.text}
                      {m.change && render ? (
                        <button
                          type="button"
                          className="dc-tool dc-tool--go is-apply"
                          disabled={Boolean(busy)}
                          onClick={() => void makeRender(render, plan, 'photo', m.change)}
                        >
                          Show this change
                        </button>
                      ) : null}
                    </div>
                  ))}
                  {chatting ? <p className="dc-busy">Thinking…</p> : null}
                </div>
                <form className="dc-composer is-composer" onSubmit={onChat}>
                  <input value={composer} onChange={(e) => setComposer(e.target.value)} placeholder="Ask about your design…" aria-label="Message the AI designer" />
                  <button type="submit" className="dc-btn dc-btn--primary" disabled={chatting}>Send</button>
                </form>
              </section>
            </>
          ) : null}
        </div>

        <aside className="dc-side is-side">
          <h2>Tentative price</h2>
          {!plan ? <p className="is-muted">Upload a photo and your suggested products, sizes and price range will appear here.</p> : null}
          {lines.map(({ item, product, price }, i) => (
            <ItemRow
              key={product.id}
              index={i}
              item={item}
              product={product}
              price={price}
              onChange={(patch) => updateItem(i, patch)}
              onRemove={() => removeItem(i)}
            />
          ))}
          {plan && plan.items.length < 6 ? (
            <label className="is-add">
              Add a product
              <select value="" onChange={(e) => addItem(e.target.value)}>
                <option value="">Choose from our catalog…</option>
                {addable.map((c) => <option key={c.id} value={c.id}>{c.category} · {c.name}</option>)}
              </select>
            </label>
          ) : null}
          <div className="dc-estimate">
            <p>Tentative total</p>
            <strong>{formatRange(total)}</strong>
            <small>Guide price from our catalog. Our team confirms the final quote after measuring your site.</small>
          </div>
          <button type="button" className="dc-btn dc-btn--primary dc-btn--block" onClick={confirmOrder}>
            {plan ? 'Confirm order with our team' : 'Talk to our team'}
          </button>
          <p className="dc-side__links">
            <Link to="/design-consult">Preferred Wardrobe AI</Link>
            {' · '}
            <Link to="/shop">Browse catalog</Link>
          </p>
        </aside>
      </div>
    </main>
  )
}

function ItemRow({
  index,
  item,
  product,
  price,
  onChange,
  onRemove,
}: {
  index: number
  item: StudioItem
  product: Product
  price: number
  onChange: (patch: Partial<StudioItem>) => void
  onRemove: () => void
}) {
  const l = studioLimits(product)
  return (
    <article className="is-item">
      <div className="is-item__top">
        <span className="is-item__n">{index + 1}</span>
        <img src={product.image} alt="" loading="lazy" />
        <div>
          <Link to={`/product/${product.id}`} target="_blank">{product.name}</Link>
          <small>{categoryName(product.categoryId)}</small>
        </div>
        <button type="button" className="is-item__x" aria-label={`Remove ${product.name}`} onClick={onRemove}>×</button>
      </div>
      {item.reason ? <p className="is-item__why">{item.reason}</p> : null}
      {isFixedPiece(product) ? (
        <p className="is-item__why">About {sizeLabel(item)} · exact size confirmed by our team</p>
      ) : (
        <div className="dc-size">
          <SizeInput label="W (ft)" value={item.widthFt} min={l.minWidth} max={l.maxWidth} onCommit={(v) => onChange({ widthFt: v })} />
          <SizeInput label="H (ft)" value={item.heightFt} min={l.minHeight} max={l.maxHeight} onCommit={(v) => onChange({ heightFt: v })} />
          {l.usesDepth ? (
            <SizeInput label="D (ft)" value={item.depthFt} min={l.minDepth} max={l.maxDepth} onCommit={(v) => onChange({ depthFt: v })} />
          ) : null}
        </div>
      )}
      <p className="is-item__price">{formatRange(price)}</p>
    </article>
  )
}

function SizeInput({ label, value, min, max, onCommit }: { label: string; value: number; min: number; max: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={0.5}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value)
          const n = Number(e.target.value)
          if (n >= min && n <= max) onCommit(n)
        }}
        onBlur={() => {
          const n = Number(draft)
          const next = Math.min(max, Math.max(min, n || value))
          onCommit(next)
          setDraft(String(next))
        }}
      />
    </label>
  )
}
