import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { categories } from '../data/catalog'
import { shopPath } from '../lib/links'
import { useCartCount } from '../hooks/useCart'
import { rememberCheckReturn } from '../lib/checkReturn'
import {
  WHATSAPP_CHAT_URL,
  WHATSAPP_DISPLAY,
} from '../lib/whatsapp'
import { CurrencySelect } from './CurrencySelect'
import { BottomNav, leaveCheckPage } from './BottomNav'
import './Layout.css'

const utilityLinks = [
  { to: '/shop', label: 'Collections' },
  { to: '/interior-ai', label: 'AI Interior Studio' },
  { to: '/design-consult', label: 'Preferred Wardrobe AI' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/chat', label: 'Chat' },
  { to: '/guides/carcass-assembly', label: 'Carcass assembly guide' },
  { to: '/favorites', label: 'Favorites' },
  { to: '/add-product', label: 'Add Product' },
]

export function Layout() {
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const cartCount = useCartCount()
  const location = useLocation()
  const navigate = useNavigate()
  const onCheck = location.pathname === '/favorites'

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [menuOpen])

  // Keep last browse page so leaving Check can restore it
  useEffect(() => {
    rememberCheckReturn(location.pathname, location.search)
  }, [location.pathname, location.search])

  const close = () => {
    setMenuOpen(false)
    setCategoriesOpen(false)
  }

  return (
    <div className="site">
      <div className="grain" aria-hidden="true" />
      <header className={`nav ${scrolled ? 'nav--scrolled' : ''} ${menuOpen ? 'nav--open' : ''}`}>
        <NavLink
          className="nav__brand"
          to="/"
          onClick={(e) => {
            close()
            if (onCheck) {
              e.preventDefault()
              leaveCheckPage(navigate)
            }
          }}
          aria-label="Priyabadal Homes home"
        >
          <img
            className="nav__logo"
            src="/brand/priyabadal-homes-logo.svg"
            alt="Priyabadal Homes"
          />
        </NavLink>

        <nav className="nav__desktop" aria-label="Shop categories">
          <NavLink to="/furnicher-ai" onClick={close}>
            FurnicherAI
          </NavLink>
          <NavLink to="/interior-ai" onClick={close}>
            AI Interior
          </NavLink>
          <NavLink to="/design-consult" onClick={close}>
            Preferred Wardrobe
          </NavLink>
          <NavLink to="/kitchmock" onClick={close}>
            KitchMock
          </NavLink>
          {categories
            .filter((cat) => cat.id !== 'kitchmock')
            .slice(0, 1)
            .map((cat) => (
              <NavLink key={cat.id} className="nav__desktop-extra" to={shopPath(cat.id)} onClick={close}>
                {cat.name}
              </NavLink>
            ))}
          <NavLink to="/chat" onClick={close}>
            Chat
          </NavLink>
          <NavLink to="/shop" onClick={close}>
            All
          </NavLink>
        </nav>

        <div className="nav__end">
          <CurrencySelect compact className="nav__currency" />
          <NavLink className="nav__cart" to="/cart" onClick={close}>
            <span className="nav__cart-label">Cart</span>
            {cartCount > 0 && <span className="nav__cart-count">{cartCount}</span>}
          </NavLink>

          <button
            className={`nav__toggle ${menuOpen ? 'is-open' : ''}`}
            type="button"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span />
            <span />
          </button>
        </div>

        <nav className={`nav__links ${menuOpen ? 'is-open' : ''}`} aria-label="Primary">
          <div className="nav__categories">
            <button
              className={`nav__categories-btn ${categoriesOpen ? 'is-open' : ''}`}
              type="button"
              aria-expanded={categoriesOpen}
              aria-controls="nav-all-categories"
              onClick={() => setCategoriesOpen((v) => !v)}
            >
              <span>All categories</span>
              <span className="nav__categories-chevron" aria-hidden="true" />
            </button>
            <div
              id="nav-all-categories"
              className={`nav__categories-panel ${categoriesOpen ? 'is-open' : ''}`}
              aria-hidden={!categoriesOpen}
            >
              {categories.map((cat) => (
                <NavLink
                  key={cat.id}
                  className="nav__category"
                  to={shopPath(cat.id)}
                  onClick={close}
                >
                  {cat.name}
                </NavLink>
              ))}
              <NavLink className="nav__category nav__category--all" to="/shop" onClick={close}>
                View full shop
              </NavLink>
            </div>
          </div>

          <div className="nav__divider" aria-hidden="true" />

          {utilityLinks.map((link) => (
            <NavLink key={link.to} className="nav__utility" to={link.to} onClick={close}>
              {link.label}
            </NavLink>
          ))}
          <NavLink className="nav__links-cart nav__utility" to="/cart" onClick={close}>
            Cart{cartCount > 0 ? ` (${cartCount})` : ''}
          </NavLink>
        </nav>
      </header>

      <Outlet />

      <footer className="footer">
        <div className="footer__brand-block">
          <img
            className="footer__logo"
            src="/brand/priyabadal-homes-logo.svg"
            alt="Priyabadal Homes — Shutters, Doors, Wall Panels"
          />
          <p className="footer__tag">
            KitchMock kitchens · Shutters · Doors · Wall Panels · Wardrobes
          </p>
        </div>

        <div className="footer__cols">
          <div>
            <p className="footer__heading">Shop</p>
            <ul>
              <li>
                <NavLink to="/furnicher-ai">FurnicherAI</NavLink>
              </li>
              <li>
                <NavLink to="/kitchmock">KitchMock</NavLink>
              </li>
              {categories.map((cat) => (
                <li key={cat.id}>
                  <NavLink to={shopPath(cat.id)}>{cat.name}</NavLink>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="footer__heading">Help</p>
            <ul>
              <li>
                <NavLink to="/how-it-works">How your order works</NavLink>
              </li>
              <li>
                <NavLink to="/cart">Cart</NavLink>
              </li>
              <li>
                <NavLink to="/favorites">Favorites</NavLink>
              </li>
              <li>
                <NavLink to="/interior-ai">AI Interior Studio</NavLink>
              </li>
              <li>
                <NavLink to="/confirm-order">Talk to our team</NavLink>
              </li>
              <li>
                <NavLink to="/chat">Chat</NavLink>
              </li>
              <li>
                <a href={WHATSAPP_CHAT_URL} target="_blank" rel="noopener noreferrer">
                  WhatsApp {WHATSAPP_DISPLAY}
                </a>
              </li>
            </ul>
          </div>
        </div>
      </footer>

      <a
        className="wa-fab"
        href={WHATSAPP_CHAT_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp"
      >
        WhatsApp
      </a>

      <BottomNav />
    </div>
  )
}
