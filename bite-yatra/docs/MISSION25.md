# Mission 25 theme architecture

This theme is a reusable Shopify storefront for Mission 25 brands. Bite Yatra is the first preset.

## Brand tokens

Theme settings control:

- Brand name, tagline, logo, favicon
- Background, surface, text, primary, secondary, accent, and border colours
- Cart type and inventory display
- Product metafield namespace and keys
- Meta Pixel ID
- Default shipping note and homepage SEO description

`snippets/css-variables.liquid` writes those colours into CSS custom properties. `assets/theme.css` reads the properties, so a new brand can change palette without rewriting sections.

Self-hosted fonts live in `assets/`. Replace the woff2 files and the `@font-face` names when another brand needs a different voice.

## Reusable sections

| Section | Role |
| --- | --- |
| `hero` | Homepage opening |
| `city-collections` | Location or category discovery |
| `featured-products` | Product-card grid |
| `tasting-boxes` | Curated bundle products |
| `founder-story` | Merchant-authored story |
| `maker-profiles` | Merchant-authored supplier profiles |
| `customer-reviews` | Merchant- or app-supplied reviews |
| `quality-info` | Process information, not certifications |
| `newsletter` | Shopify customer signup |

Header and footer sit in section groups. Product, collection, cart, search, and content templates are JSON templates so merchants can add sections without code.

## Content rules

Do not hard-code reviews, supplier histories, certifications, or product claims. Sections show an empty state until the merchant adds approved content. Product facts come from Shopify metafields.

## Commerce boundary

Keep cart, checkout, inventory, discounts, taxes, shipping rates, and orders on Shopify. Theme JavaScript may call the Ajax Cart API (`/cart/add.js`, `/cart/change.js`, `/cart.js`) and then send the shopper to `/checkout`.
