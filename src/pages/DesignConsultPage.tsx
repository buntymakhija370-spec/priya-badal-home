import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { formatRange, saveOrderDraft, studioChat } from '../lib/interiorStudio'
import { getAllProducts, getProductById } from '../lib/products'
import {
  PREFERRED_WARDROBE_OPTIONS,
  buildDesignerWhatsApp,
  loadDesignLead,
  roughWardrobeEstimate,
  saveDesignLead,
  wardrobeProductsForPrefer,
  type DesignLead,
  type PreferredWardrobeKind,
  type ReferenceInsight,
} from '../lib/designConsult'
import {
  analyzeDesignReference,
  fetchDesignConsultStatus,
  generateFreeDesignLooks,
} from '../lib/designConsultApi'
import { fileToDataUrl, VISUALISE_COLOURS } from '../lib/visualise'
import { WHATSAPP_DISPLAY } from '../lib/whatsapp'
import './DesignConsultPage.css'

type ChatMsg = {
  id: string
  role: 'ai' | 'user'
  text: string
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export function DesignConsultPage() {
  const navigate = useNavigate()
  const products = useMemo(() => getAllProducts(), [])
  const [lead, setLead] = useState<DesignLead | null>(() => loadDesignLead())
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [leadError, setLeadError] = useState<string | null>(null)

  const [prefer, setPrefer] = useState<PreferredWardrobeKind>('any')
  const [productId, setProductId] = useState('')
  const [widthFt, setWidthFt] = useState(8)
  const [heightFt, setHeightFt] = useState(7)
  const [depthFt, setDepthFt] = useState(2)
  const [spaceUrl, setSpaceUrl] = useState<string | null>(null)
  const [dreamUrl, setDreamUrl] = useState<string | null>(null)
  const [insight, setInsight] = useState<ReferenceInsight | null>(null)
  const [lookA, setLookA] = useState<string | null>(null)
  const [lookB, setLookB] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [aiOn, setAiOn] = useState(false)
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [composer, setComposer] = useState('')
  const threadRef = useRef<HTMLDivElement>(null)

  const preferredList = useMemo(
    () => wardrobeProductsForPrefer(products, prefer),
    [products, prefer],
  )
  const product = productId ? getProductById(productId) : undefined
  const estimate = useMemo(() => {
    if (!product) return null
    return roughWardrobeEstimate({
      product,
      widthFt,
      heightFt,
      depthFt,
    })
  }, [product, widthFt, heightFt, depthFt])

  const designerHref = useMemo(() => {
    if (!lead) return '#'
    return buildDesignerWhatsApp({
      lead,
      product,
      prefer,
      widthFt,
      heightFt,
      depthFt,
      estimateInr: estimate?.unitPrice,
      materials: insight?.materials,
      shutterType: insight?.shutterType,
      insightSummary: insight?.summary,
      lookA,
      lookB,
    })
  }, [
    lead,
    product,
    prefer,
    widthFt,
    heightFt,
    depthFt,
    estimate,
    insight,
    lookA,
    lookB,
  ])

  useEffect(() => {
    void fetchDesignConsultStatus().then((s) => setAiOn(s.configured))
  }, [])

  useEffect(() => {
    if (!lead) return
    if (messages.length) return
    setMessages([
      {
        id: uid(),
        role: 'ai',
        text: `Welcome ${lead.name.split(' ')[0] || ''} — this is your free Preferred Wardrobe design board.\n\n1) Choose a preferred wardrobe style\n2) Upload your space photo\n3) Paste an Instagram / dream screenshot\n4) AI reads materials & gives a rough catalog estimate\n5) Get two live looks, then talk to our designer.`,
      },
    ])
  }, [lead, messages.length])

  useEffect(() => {
    const el = threadRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages.length, lookA, lookB, insight, busy])

  function pushAi(text: string) {
    setMessages((prev) => [...prev, { id: uid(), role: 'ai', text }])
  }
  function pushUser(text: string) {
    setMessages((prev) => [...prev, { id: uid(), role: 'user', text }])
  }

  function onLeadSubmit(e: FormEvent) {
    e.preventDefault()
    setLeadError(null)
    const n = name.trim()
    const em = email.trim()
    const ph = phone.trim().replace(/\s+/g, '')
    if (n.length < 2) {
      setLeadError('Please enter your name.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      setLeadError('Please enter a valid email.')
      return
    }
    if (!/^\+?\d{10,13}$/.test(ph)) {
      setLeadError('Please enter a valid mobile number (10–13 digits).')
      return
    }
    const saved = saveDesignLead({ name: n, email: em, phone: ph })
    setLead(saved)
  }

  async function onSpaceFile(file: File | null) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setStatus('Space photo must be JPG or PNG.')
      return
    }
    setBusy('Reading space photo…')
    try {
      const url = await fileToDataUrl(file)
      setSpaceUrl(url)
      pushUser('Uploaded my space photograph')
      pushAi(
        'Space photo received. Next: attach an Instagram / dream wardrobe screenshot so AI can read materials (PU, open shelves, laminate…) and match a Preferred Wardrobe.',
      )
    } catch {
      setStatus('Could not read that photo.')
    } finally {
      setBusy(null)
    }
  }

  async function onDreamFile(file: File | null) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setStatus('Reference must be JPG or PNG (Instagram screenshot works).')
      return
    }
    setBusy('AI reading your dream / Instagram screenshot…')
    try {
      const url = await fileToDataUrl(file)
      setDreamUrl(url)
      pushUser('Sent Instagram / dream wardrobe screenshot')

      const catalog = preferredList.map((p) => ({
        id: p.id,
        name: p.name,
        subcategoryId: p.subcategoryId,
        tagline: p.description?.slice(0, 80),
      }))
      const result = await analyzeDesignReference({
        referenceDataUrl: url,
        spaceDataUrl: spaceUrl || undefined,
        prefer,
        catalog,
      })
      if (!result) {
        pushAi(
          aiOn
            ? 'I could not read that screenshot clearly. Pick a Preferred Wardrobe below, or try another photo.'
            : 'AI key is not connected yet (owner: /ai-admin). You can still pick a Preferred Wardrobe and talk to our designer.',
        )
        return
      }
      setInsight(result)
      if (result.suggestedWidthFt) setWidthFt(result.suggestedWidthFt)
      if (result.suggestedHeightFt) setHeightFt(result.suggestedHeightFt)
      const matchId =
        result.suggestedProductIds.find((id) =>
          preferredList.some((p) => p.id === id),
        ) || result.suggestedProductIds[0]
      if (matchId && getProductById(matchId)) setProductId(matchId)

      pushAi(
        [
          '**What I see on your reference**',
          result.summary,
          result.materials.length
            ? `Materials: ${result.materials.join(', ')}`
            : null,
          `Shutters: ${result.shutterType} · ${result.openOrClosed}`,
          result.finishGuess ? `Finish guess: ${result.finishGuess}` : null,
          matchId
            ? `Suggested Preferred Wardrobe match is selected below — rough estimate updates with your size.`
            : 'Pick a Preferred Wardrobe style below for a rough estimate.',
        ]
          .filter(Boolean)
          .join('\n'),
      )
    } catch {
      pushAi('Something went wrong reading the screenshot. Try again or pick a wardrobe manually.')
    } finally {
      setBusy(null)
    }
  }

  async function runDualLooks() {
    if (!spaceUrl || !product) {
      setStatus('Add a space photo and select a Preferred Wardrobe first.')
      return
    }
    setBusy('Making two live design looks…')
    setStatus(null)
    pushUser('Generate two drawings / visualisations')
    const colour = VISUALISE_COLOURS[0]!
    const result = await generateFreeDesignLooks({
      spaceDataUrl: spaceUrl,
      dreamDataUrl: dreamUrl || undefined,
      product,
      widthFt,
      heightFt,
      depthFt,
      colourHex: colour.hex,
      colourLabel: colour.label,
      notes: insight
        ? `Reference materials: ${insight.materials.join(', ')}. ${insight.styleNotes}`
        : undefined,
    })
    setBusy(null)
    if (result.error) {
      pushAi(
        result.code === 'MISSING_AI_KEY'
          ? 'The design AI is not connected yet. Meanwhile, tap Talk to designer with your rough estimate.'
          : `Could not generate looks: ${result.error}`,
      )
      return
    }
    setLookA(result.lookA || null)
    setLookB(result.lookB || null)
    pushAi(
      'Here are **two live looks** of your space with the Preferred Wardrobe. Rough estimate is a catalog guide only — talk to our designer to make the dream look real and confirm final quote.',
    )
  }

  function confirmOrder() {
    saveOrderDraft(
      {
        source: '/design-consult',
        title: 'Preferred Wardrobe',
        summary: insight?.summary || '',
        lines:
          product && estimate
            ? [{ name: product.name, size: `${widthFt} × ${heightFt} × ${depthFt} ft`, range: formatRange(estimate.unitPrice, true), productId: product.id }]
            : [],
        total: estimate ? formatRange(estimate.unitPrice, true) : '',
        details: insight?.materials.length ? [`Materials: ${insight.materials.join(', ')}`] : [],
      },
      lookA || spaceUrl,
    )
    navigate('/confirm-order')
  }

  async function sendComposer(e: FormEvent) {
    e.preventDefault()
    const t = composer.trim()
    if (!t) return
    const history = messages.map((m) => ({ role: m.role === 'user' ? ('user' as const) : ('assistant' as const), text: m.text }))
    pushUser(t)
    setComposer('')
    if (aiOn) {
      setBusy('Thinking…')
      try {
        const res = await studioChat({
          message: t,
          history,
          context: [
            'Preferred Wardrobe design consultation.',
            product ? `Selected wardrobe: ${product.name}. ${product.description}` : 'No wardrobe selected yet.',
            `Size: ${widthFt} × ${heightFt} × ${depthFt} ft`,
            estimate ? `Tentative price: ${formatRange(estimate.unitPrice, true)}` : '',
            insight ? `Reference: ${insight.summary} Materials: ${insight.materials.join(', ')}` : '',
            `Available wardrobes: ${preferredList.slice(0, 20).map((p) => p.name).join(', ')}`,
          ].join('\n'),
        })
        pushAi(res.reply)
        return
      } catch {
        /* fall back to the built-in replies */
      } finally {
        setBusy(null)
      }
    }
    const lower = t.toLowerCase()
    if (/designer|whatsapp|call|consult|talk/.test(lower)) {
      pushAi(
        `Perfect — tap **Talk to our designer** below. We’ll open WhatsApp with your size, Preferred Wardrobe, materials note, and rough estimate so the team can close the look with you.`,
      )
      return
    }
    if (/estimate|price|cost|quote/.test(lower)) {
      pushAi(
        estimate && product
          ? `Rough catalog guide for **${product.name}** at ${widthFt}×${heightFt}×${depthFt} ft is **${formatRange(estimate.unitPrice)}** (with carcass scope). Final quote after site measure on WhatsApp.`
          : 'Select a Preferred Wardrobe and size first — then I can show a rough estimate.',
      )
      return
    }
    pushAi(
      'Share a space photo + Instagram dream screenshot, pick your Preferred Wardrobe, then Generate two looks — or ask for estimate / talk to designer anytime.',
    )
  }

  if (!lead) {
    return (
      <main className="dc">
        <section className="dc-gate">
          <div className="dc-gate__glow" aria-hidden="true" />
          <div className="dc-gate__card">
            <p className="dc-gate__eyebrow">Free design AI · Preferred Wardrobe</p>
            <h1>Make your dream wardrobe look real</h1>
            <p className="dc-gate__lede">
              Upload your room photo and an Instagram dream shot. Our AI reads materials, matches a
              Preferred Wardrobe, shows two live looks, and a rough estimate — then you talk to our
              designer.
            </p>
            <form className="dc-gate__form" onSubmit={onLeadSubmit}>
              <label>
                Name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  required
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  autoComplete="email"
                  required
                />
              </label>
              <label>
                Mobile / WhatsApp
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  autoComplete="tel"
                  required
                />
              </label>
              {leadError ? <p className="dc-gate__error">{leadError}</p> : null}
              <button type="submit" className="dc-btn dc-btn--primary">
                Open design chat board
              </button>
            </form>
            <p className="dc-gate__fine">
              Free to start. Exact production quote is confirmed with our designer on WhatsApp (
              {WHATSAPP_DISPLAY}).
            </p>
          </div>
        </section>
      </main>
    )
  }

  return (
    <main className="dc dc--board">
      <header className="dc-top">
        <div>
          <p className="dc-top__eyebrow">Preferred Wardrobe · Free design consult</p>
          <h1>Design chat board</h1>
          <p className="dc-top__sub">
            {lead.name} · {aiOn ? 'AI designer on' : 'AI designer offline'} · rough
            estimate → designer
          </p>
        </div>
        <a className="dc-btn dc-btn--primary" href={designerHref} target="_blank" rel="noreferrer">
          Talk to our designer
        </a>
      </header>

      <div className="dc-layout">
        <section className="dc-chat" aria-label="Design consult chat">
          <div className="dc-chat__thread" ref={threadRef}>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`dc-bubble dc-bubble--${m.role}`}
                style={{ whiteSpace: 'pre-wrap' }}
              >
                {m.text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
              </div>
            ))}
            {busy ? <p className="dc-busy">{busy}</p> : null}

            {insight ? (
              <div className="dc-insight">
                <strong>Reference read</strong>
                <p>{insight.summary}</p>
                {insight.materials.length ? (
                  <p>Materials: {insight.materials.join(' · ')}</p>
                ) : null}
              </div>
            ) : null}

            {(lookA || lookB) && (
              <div className="dc-looks">
                {lookA ? (
                  <figure>
                    <img src={lookA} alt="Look A — preferred wardrobe in your space" />
                    <figcaption>Look A · replace in your space</figcaption>
                  </figure>
                ) : null}
                {lookB ? (
                  <figure>
                    <img src={lookB} alt="Look B — dream-inspired redesign" />
                    <figcaption>Look B · dream-inspired redesign</figcaption>
                  </figure>
                ) : null}
              </div>
            )}
          </div>

          <div className="dc-tools">
            <label className="dc-tool">
              Space photo
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => void onSpaceFile(e.target.files?.[0] || null)}
              />
            </label>
            <label className="dc-tool">
              Instagram / dream shot
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => void onDreamFile(e.target.files?.[0] || null)}
              />
            </label>
            <button
              type="button"
              className="dc-tool dc-tool--go"
              onClick={() => void runDualLooks()}
              disabled={Boolean(busy) || !spaceUrl || !product}
            >
              Make 2 live looks
            </button>
          </div>

          <form className="dc-composer" onSubmit={sendComposer}>
            <input
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              placeholder="Ask estimate, materials, or say talk to designer…"
              aria-label="Message design board"
            />
            <button type="submit" className="dc-btn dc-btn--primary">
              Send
            </button>
          </form>
        </section>

        <aside className="dc-side">
          <h2>Preferred wardrobe for select</h2>
          <div className="dc-prefer">
            {PREFERRED_WARDROBE_OPTIONS.map((o) => (
              <button
                key={o.id}
                type="button"
                className={prefer === o.id ? 'is-on' : ''}
                onClick={() => {
                  setPrefer(o.id)
                  setProductId('')
                }}
              >
                <strong>{o.label}</strong>
                <span>{o.blurb}</span>
              </button>
            ))}
          </div>

          <h3>Select a style</h3>
          <div className="dc-products">
            {preferredList.map((p) => (
              <button
                key={p.id}
                type="button"
                className={productId === p.id ? 'is-on' : ''}
                onClick={() => setProductId(p.id)}
              >
                <img src={p.image} alt="" loading="lazy" />
                <span>
                  <strong>{p.name}</strong>
                  <em>{p.subcategoryId}</em>
                </span>
              </button>
            ))}
          </div>

          <h3>Rough size (ft)</h3>
          <div className="dc-size">
            <label>
              W
              <input
                type="number"
                min={3}
                max={20}
                step={0.5}
                value={widthFt}
                onChange={(e) => setWidthFt(Number(e.target.value) || 8)}
              />
            </label>
            <label>
              H
              <input
                type="number"
                min={4}
                max={12}
                step={0.5}
                value={heightFt}
                onChange={(e) => setHeightFt(Number(e.target.value) || 7)}
              />
            </label>
            <label>
              D
              <input
                type="number"
                min={1}
                max={4}
                step={0.1}
                value={depthFt}
                onChange={(e) => setDepthFt(Number(e.target.value) || 2)}
              />
            </label>
          </div>

          <div className="dc-estimate">
            <p>Rough catalog guide</p>
            <strong>
              {estimate && product ? formatRange(estimate.unitPrice) : '—'}
            </strong>
            <small>Not factory MRP · designer confirms final quote</small>
          </div>

          {spaceUrl || dreamUrl ? (
            <div className="dc-thumbs">
              {spaceUrl ? (
                <figure>
                  <img src={spaceUrl} alt="Your space" />
                  <figcaption>Your space</figcaption>
                </figure>
              ) : null}
              {dreamUrl ? (
                <figure>
                  <img src={dreamUrl} alt="Dream reference" />
                  <figcaption>Dream / IG</figcaption>
                </figure>
              ) : null}
            </div>
          ) : null}

          {status ? <p className="dc-status">{status}</p> : null}

          <a className="dc-btn dc-btn--primary dc-btn--block" href={designerHref} target="_blank" rel="noreferrer">
            Talk to our designer · {WHATSAPP_DISPLAY}
          </a>
          <button type="button" className="dc-btn dc-btn--primary dc-btn--block" onClick={confirmOrder}>
            Confirm order
          </button>
          <p className="dc-side__links">
            <Link to="/interior-ai">AI Interior Studio</Link>
            {' · '}
            <Link to="/shop/wardrobe">Browse Preferred Wardrobe shop</Link>
            {' · '}
            <Link to="/chat">Main chat</Link>
          </p>
        </aside>
      </div>
    </main>
  )
}
