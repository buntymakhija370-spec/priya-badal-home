import { Link } from 'react-router-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { categories, type Category } from '../data/catalog'
import { BRAND_STATS } from '../data/brandStats'
import { MATERIAL_POINTS, MATERIALS_LEDE } from '../data/materials'
import { ORDER_STEPS } from '../data/orderProcess'
import { getAllProducts } from '../lib/products'
import { ProductCard } from '../components/ProductCard'
import './HomePage.css'

const CATEGORY_CLIP_SECONDS = 10

function CategorySlide({
  cat,
  active,
  index,
  total,
}: {
  cat: Category
  active: boolean
  index: number
  total: number
}) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const el = videoRef.current
    if (!el) return
    if (active) {
      void el.play().catch(() => undefined)
    } else {
      el.pause()
      el.currentTime = 0
    }
  }, [active])

  return (
    <article className={`home-cat ${active ? 'is-active' : ''}`}>
      <Link className="home-cat__media" to={`/shop/${cat.id}`} aria-label={`Shop ${cat.name}`}>
        {cat.video ? (
          <video
            ref={videoRef}
            className="home-cat__video"
            src={cat.video}
            poster={cat.image}
            muted
            playsInline
            loop
            preload={active ? 'auto' : 'metadata'}
            onTimeUpdate={() => {
              const el = videoRef.current
              if (!el || !active) return
              if (el.currentTime >= CATEGORY_CLIP_SECONDS) {
                el.currentTime = 0
                void el.play().catch(() => undefined)
              }
            }}
          />
        ) : (
          <img src={cat.image} alt="" loading="lazy" />
        )}
        <div className="home-cat__wash" aria-hidden="true" />
        <div className="home-cat__copy">
          <p className="home-cat__count">
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </p>
          <h3 className="home-cat__label">{cat.name}</h3>
          <span className="home-cat__cta">Shop collection</span>
        </div>
      </Link>
    </article>
  )
}

export function HomePage() {
  const featured = useMemo(() => {
    const all = getAllProducts()
    const leather = all.filter((p) => p.categoryId === 'leather-shutters').slice(0, 2)
    const rest = all
      .filter((p) => p.categoryId !== 'leather-shutters')
      .slice(0, Math.max(0, 4 - leather.length))
    return [...leather, ...rest]
  }, [])
  const trackRef = useRef<HTMLDivElement>(null)
  const [activeIndex, setActiveIndex] = useState(0)

  const nextCategory = categories[(activeIndex + 1) % categories.length]
  const hasNext = activeIndex < categories.length - 1

  useEffect(() => {
    const root = trackRef.current
    if (!root) return

    const slides = Array.from(root.querySelectorAll<HTMLElement>('.home-cat'))
    if (slides.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (!visible?.target) return
        const idx = slides.indexOf(visible.target as HTMLElement)
        if (idx >= 0) setActiveIndex(idx)
      },
      { root, threshold: [0.55, 0.75], rootMargin: '0px -12% 0px -12%' },
    )

    slides.forEach((slide) => observer.observe(slide))
    return () => observer.disconnect()
  }, [])

  const scrollToIndex = (index: number) => {
    const root = trackRef.current
    const slide = root?.querySelectorAll<HTMLElement>('.home-cat')[index]
    slide?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })
  }

  return (
    <main>
      <section className="hero">
        <div className="hero__media" aria-hidden="true">
          <div className="hero__wash" />
          <video
            className="hero__image"
            src="/products/categories/kitchen.mp4"
            poster="/products/categories/kitchen.jpg"
            muted
            playsInline
            autoPlay
            loop
            preload="metadata"
          />
        </div>
        <div className="hero__content">
          <div className="hero__brand reveal reveal--1">
            <img
              className="hero__logo"
              src="/brand/priyabadal-homes-logo.svg"
              alt="Priyabadal Homes — Shutters, Doors, Wall Panels"
            />
          </div>
          <h1 className="hero__headline reveal reveal--2">
            Made-to-measure interiors with clear prices.
          </h1>
          <p className="hero__lede reveal reveal--3">
            One chat for price, carcass, materials, and room visualisation — then
            WhatsApp for the final quote.
          </p>
          <div className="hero__actions reveal reveal--4">
            <Link className="btn btn--primary" to="/chat">
              Open Chat
            </Link>
            <Link className="btn btn--ghost" to="/shop">
              Browse shop
            </Link>
          </div>
        </div>
      </section>

      <section className="home-furnicher" aria-label="AI Interior Studio">
        <div className="home-furnicher__frame">
          <p className="home-furnicher__eyebrow">Free · AI Interior Studio</p>
          <Link className="home-furnicher__link" to="/interior-ai">
            <div className="home-furnicher__media" aria-hidden="true">
              <img src="/products/categories/wall-panels.jpg" alt="" loading="eager" />
              <div className="home-furnicher__wash" />
            </div>
            <div className="home-furnicher__copy">
              <p className="home-furnicher__brand">AI Interior Studio</p>
              <h2 className="home-furnicher__title">One photo of your space → a full 3D design</h2>
              <p className="home-furnicher__lede">
                Empty room or renovation: upload a photo and get design suggestions, a 3D view,
                dimensions and a tentative price. Our team confirms your order personally.
              </p>
              <span className="home-furnicher__cta">Design my space</span>
            </div>
          </Link>
        </div>
      </section>

      <section className="home-furnicher" aria-label="Preferred Wardrobe free design AI">
        <div className="home-furnicher__frame">
          <p className="home-furnicher__eyebrow">Free · Preferred Wardrobe</p>
          <Link className="home-furnicher__link" to="/design-consult">
            <div className="home-furnicher__media" aria-hidden="true">
              <img src="/products/categories/wardrobe.jpg" alt="" loading="eager" />
              <div className="home-furnicher__wash" />
            </div>
            <div className="home-furnicher__copy">
              <p className="home-furnicher__brand">Preferred Wardrobe AI</p>
              <h2 className="home-furnicher__title">Space photo + dream shot → two live looks</h2>
              <p className="home-furnicher__lede">
                Drop your room photo and an Instagram wardrobe screenshot. AI reads materials,
                matches our Preferred Wardrobe range, shows a rough estimate, then you talk to
                our designer.
              </p>
              <span className="home-furnicher__cta">Open free design consult</span>
            </div>
          </Link>
        </div>
      </section>

      <section className="home-furnicher" aria-label="FurnicherAI bulk furniture">
        <div className="home-furnicher__frame">
          <p className="home-furnicher__eyebrow">Bulk · Hotels &amp; hostels</p>
          <Link className="home-furnicher__link" to="/furnicher-ai">
            <div className="home-furnicher__media" aria-hidden="true">
              <img src="/products/categories/wardrobe.jpg" alt="" loading="eager" />
              <div className="home-furnicher__wash" />
            </div>
            <div className="home-furnicher__copy">
              <p className="home-furnicher__brand">FurnicherAI</p>
              <h2 className="home-furnicher__title">Bulk furniture, AI project desk</h2>
              <p className="home-furnicher__lede">
                For hotel &amp; hostel fit-outs — explore beds, bedside, wardrobes, TV units,
                build a full BOQ. Separate bulk lineup from Priyabadal Homes.
              </p>
              <span className="home-furnicher__cta">Start FurnicherAI</span>
            </div>
          </Link>
        </div>
      </section>

      <section className="home-kitchmock" aria-label="KitchMock kitchens">
        <div className="home-kitchmock__frame">
          <p className="home-kitchmock__eyebrow">Kitchen venture</p>
          <Link className="home-kitchmock__link" to="/kitchmock">
            <div className="home-kitchmock__media" aria-hidden="true">
              <img
                src="/products/categories/kitchen.jpg"
                alt=""
                loading="eager"
              />
              <div className="home-kitchmock__wash" />
            </div>
            <div className="home-kitchmock__copy">
              <p className="home-kitchmock__brand">KitchMock</p>
              <h2 className="home-kitchmock__title">See it. Touch it. Then build it.</h2>
              <p className="home-kitchmock__lede">
                Prototype-led modular kitchens — inspect a real 2–3 ft cabinet before
                full factory build. A dedicated venture of Priyabadal Homes.
              </p>
              <span className="home-kitchmock__cta">Explore KitchMock</span>
            </div>
          </Link>
        </div>
      </section>

      <section className="home-leena" aria-label="Leena leather shutters">
        <div className="home-leena__frame">
          <p className="home-leena__eyebrow">Featured collection</p>
          <Link className="home-leena__link" to="/shop/leather-shutters">
            <div className="home-leena__media" aria-hidden="true">
              <img
                src="/products/categories/leather-shutters.jpg"
                alt=""
                loading="eager"
              />
              <div className="home-leena__wash" />
            </div>
            <div className="home-leena__copy">
              <p className="home-leena__brand">Leena</p>
              <h2 className="home-leena__title">Leather Shutters</h2>
              <p className="home-leena__lede">
                High-demand padded leather façades — Linear, Urban, Modu, Nawabee,
                Zardosi, Wave &amp; Aura — measured to your wardrobe.
              </p>
              <span className="home-leena__cta">Shop Leena leather shutters</span>
            </div>
          </Link>
        </div>
      </section>

      <section className="home-cats" id="categories" aria-label="Shop categories">
        <header className="home-cats__head">
          <div>
            <p className="eyebrow">Collections</p>
            <h2>Swipe to explore</h2>
          </div>
          <p className="home-cats__hint">
            {activeIndex + 1} of {categories.length}
            {hasNext ? ` · Next: ${nextCategory?.name}` : ' · End of list'}
          </p>
        </header>

        <div className="home-cats__rail">
          <div ref={trackRef} className="home-cats__track">
            {categories.map((cat, index) => (
              <CategorySlide
                key={cat.id}
                cat={cat}
                active={activeIndex === index}
                index={index}
                total={categories.length}
              />
            ))}
          </div>
        </div>

        <div className="home-cats__footer">
          <div className="home-cats__dots" role="tablist" aria-label="Category slides">
            {categories.map((cat, index) => (
              <button
                key={cat.id}
                type="button"
                className={`home-cats__dot ${activeIndex === index ? 'is-active' : ''}`}
                aria-label={`Show ${cat.name}`}
                aria-current={activeIndex === index ? 'true' : undefined}
                onClick={() => scrollToIndex(index)}
              />
            ))}
          </div>

          {hasNext && nextCategory ? (
            <button
              type="button"
              className="home-cats__next"
              onClick={() => scrollToIndex(activeIndex + 1)}
            >
              <span className="home-cats__next-label">Next</span>
              <strong>{nextCategory.name}</strong>
              <span className="home-cats__next-thumb" aria-hidden="true">
                <img src={nextCategory.image} alt="" />
              </span>
            </button>
          ) : (
            <Link className="home-cats__next home-cats__next--done" to="/shop">
              <span className="home-cats__next-label">Browse</span>
              <strong>All collections</strong>
            </Link>
          )}
        </div>
      </section>

      <section className="home-trust" aria-label="Why shop with us">
        <ul>
          <li>
            <strong>Made to measure</strong>
            <span>Sized to your wall in feet</span>
          </li>
          <li>
            <strong>Transparent pricing</strong>
            <span>See estimates before you enquire</span>
          </li>
          <li>
            <strong>On-site assembly</strong>
            <span>Carpenter installation support</span>
          </li>
          <li>
            <strong>WhatsApp quotes</strong>
            <span>Confirm orders on chat</span>
          </li>
        </ul>
      </section>

      <section className="home-impact" aria-labelledby="home-impact-title">
        <div className="home-impact__intro">
          <p className="eyebrow">Across India</p>
          <h2 id="home-impact-title">Trusted at scale</h2>
        </div>
        <ul className="home-impact__stats">
          {BRAND_STATS.map((stat) => (
            <li key={stat.id}>
              <strong>{stat.value}</strong>
              <span>{stat.label}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="home-process" aria-labelledby="home-process-title">
        <div className="home-process__head">
          <div>
            <p className="eyebrow">Custom orders</p>
            <h2 id="home-process-title">How your custom order works</h2>
            <p>
              From choosing a look to carpenter fitting — made to your wall size,
              with WhatsApp quotes at every step.
            </p>
          </div>
          <Link className="btn btn--outline" to="/how-it-works">
            Full details
          </Link>
        </div>
        <ol className="home-process__steps">
          {ORDER_STEPS.map((step, index) => (
            <li key={step.id}>
              <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <strong>{step.title}</strong>
              <em>{step.summary}</em>
            </li>
          ))}
        </ol>
      </section>

      <section className="home-materials" aria-labelledby="home-materials-title">
        <div className="home-materials__media" aria-hidden="true">
          <img
            src="/products/categories/wardrobe.jpg"
            alt=""
            loading="lazy"
          />
          <div className="home-materials__wash" />
        </div>
        <div className="home-materials__content">
          <p className="eyebrow">Materials</p>
          <h2 id="home-materials-title">
            Premium Materials,
            <br />
            Zero Compromise
          </h2>
          <p className="home-materials__lede">{MATERIALS_LEDE}</p>
          <ul className="home-materials__list">
            {MATERIAL_POINTS.map((point) => (
              <li key={point.id}>
                <strong>{point.title}</strong>
                <span>{point.body}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="home-featured">
        <div className="home-featured__head">
          <div>
            <p className="eyebrow">Featured</p>
            <h2>Popular pieces</h2>
          </div>
          <Link className="btn btn--outline" to="/shop">
            View all
          </Link>
        </div>
        <div className="product-grid">
          {featured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      <section className="home-cta">
        <p className="eyebrow">Chat</p>
        <h2>One place for every question.</h2>
        <p>
          Pricing, carcass help, materials, product info, and room visualisation — ask in
          chat like a normal conversation. Attach a photo when you want to see the look.
        </p>
        <Link className="btn btn--dark" to="/chat">
          Open Chat
        </Link>
      </section>
    </main>
  )
}
