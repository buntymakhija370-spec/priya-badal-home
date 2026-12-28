import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { loadDesignLead } from '../lib/designConsult'
import { draftText, loadOrderDraft, orderWhatsApp, submitOrder, type OrderRequest } from '../lib/interiorStudio'
import { WHATSAPP_DISPLAY, WHATSAPP_QUOTE_NUMBER } from '../lib/whatsapp'
import './DesignConsultPage.css'
import './InteriorStudioPage.css'

export function ConfirmOrderPage() {
  const [{ draft, image }] = useState(() => loadOrderDraft())
  const [req, setReq] = useState<OrderRequest>(() => {
    const lead = loadDesignLead()
    return {
      name: lead?.name || '',
      email: lead?.email || '',
      phone: lead?.phone || '',
      city: '',
      callTime: 'Anytime',
      notes: '',
      brief: draftText(draft),
    }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string | null } | null>(null)

  const set = (key: keyof OrderRequest) => (e: { target: { value: string } }) =>
    setReq((r) => ({ ...r, [key]: e.target.value }))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const phone = req.phone.replace(/[\s-]/g, '')
    if (req.name.trim().length < 2 || !/^\+?\d{10,13}$/.test(phone)) {
      setError('Please enter your name and a valid mobile number.')
      return
    }
    setError(null)
    setBusy(true)
    const clean = { ...req, name: req.name.trim(), phone }
    setReq(clean)
    const id = await submitOrder(clean)
    setBusy(false)
    setDone({ id })
  }

  return (
    <main className="dc dc--board">
      <header className="dc-top">
        <div>
          <p className="dc-top__eyebrow">Priyabadal Homes team</p>
          <h1>Confirm your order with our team</h1>
          <p className="dc-top__sub">A real person from our team will contact you to finalise measurements, price and your order.</p>
        </div>
      </header>

      <div className="dc-layout">
        <section className="is-card">
          {done ? (
            <div className="is-done" role="status">
              <h2>{done.id ? 'Thank you. Your request is with our team.' : 'One last step'}</h2>
              <p>
                {done.id
                  ? `Your request number is ${done.id}. Our team will call you on ${req.phone}. To reach us right away, send this request on WhatsApp.`
                  : 'Send your request on WhatsApp or call us, and our team will take it from here.'}
              </p>
              <div className="is-actions">
                <a className="dc-btn dc-btn--primary" href={orderWhatsApp(req, done.id)} target="_blank" rel="noreferrer">
                  Send on WhatsApp
                </a>
                <a className="dc-btn is-btn-ghost" href={`tel:+${WHATSAPP_QUOTE_NUMBER}`}>
                  Call {WHATSAPP_DISPLAY}
                </a>
              </div>
              {image?.startsWith('data:') ? (
                <p className="is-muted">
                  <a href={image} download="priyabadal-design.jpg">Download your design</a> and attach it in WhatsApp so our team sees the same look.
                </p>
              ) : null}
            </div>
          ) : (
            <form onSubmit={onSubmit}>
              <h2>How should we reach you?</h2>
              <div className="is-fields">
                <label>
                  Name
                  <input value={req.name} onChange={set('name')} autoComplete="name" required />
                </label>
                <label>
                  Mobile / WhatsApp
                  <input type="tel" value={req.phone} onChange={set('phone')} autoComplete="tel" required />
                </label>
                <label>
                  Email
                  <input type="email" value={req.email} onChange={set('email')} autoComplete="email" />
                </label>
                <label>
                  City
                  <input value={req.city} onChange={set('city')} autoComplete="address-level2" />
                </label>
                <label>
                  Best time to call
                  <select value={req.callTime} onChange={set('callTime')}>
                    <option>Anytime</option>
                    <option>Morning (10 am – 1 pm)</option>
                    <option>Afternoon (1 pm – 5 pm)</option>
                    <option>Evening (5 pm – 8 pm)</option>
                  </select>
                </label>
                <label className="is-fields__wide">
                  Notes for our team
                  <textarea rows={3} value={req.notes} onChange={set('notes')} />
                </label>
              </div>
              {error ? <p className="dc-status" role="alert">{error}</p> : null}
              <button type="submit" className="dc-btn dc-btn--primary dc-btn--block" disabled={busy}>
                {busy ? 'Sending…' : 'Request confirmation call'}
              </button>
              <p className="is-muted">No payment is taken here. Your order is confirmed only after you speak with our team.</p>
            </form>
          )}
          <ol className="is-steps">
            <li><strong>We call you</strong> to understand your requirements.</li>
            <li><strong>Site measurement</strong> confirms the exact sizes.</li>
            <li><strong>Final quote</strong> is shared and your order is confirmed.</li>
          </ol>
        </section>

        <aside className="dc-side">
          <h2>Your design</h2>
          {draft ? (
            <>
              {image ? <img className="is-draft-img" src={image} alt="Your selected design" /> : null}
              <h3>{draft.title}</h3>
              {draft.summary ? <p className="is-muted">{draft.summary}</p> : null}
              <ul className="is-draft-lines">
                {draft.lines.map((l) => (
                  <li key={l.name}>
                    <strong>{l.name}</strong>
                    <span>{l.size} · {l.range}</span>
                  </li>
                ))}
              </ul>
              {draft.total ? (
                <div className="dc-estimate">
                  <p>Tentative total</p>
                  <strong>{draft.total}</strong>
                  <small>Final price is confirmed by our team.</small>
                </div>
              ) : null}
              <p className="dc-side__links">
                <Link to={draft.source}>Back to design</Link>
              </p>
            </>
          ) : (
            <p className="is-muted">
              Tell us what you need in the notes, or <Link to="/interior-ai">create a design first</Link>.
            </p>
          )}
        </aside>
      </div>
    </main>
  )
}
