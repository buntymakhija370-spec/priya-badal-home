# Bite Yatra — Shopify theme

Mobile-first Online Store 2.0 theme for Bite Yatra, built as a Mission 25 base that another brand can restyle through theme settings.

The existing Priya Badal Home site in this repository is unchanged. Upload the `bite-yatra` folder as a Shopify theme.

## What the theme uses from Shopify

- Cart, checkout, inventory, customer accounts, and order history stay on Shopify.
- Product price, availability, and tracked inventory come from the product record.
- Newsletter signup uses the Shopify customer form and tags the customer `newsletter`.
- Checkout buttons go to Shopify checkout. This theme does not process payments.

## Product metafields

Create these product metafields in namespace `custom` (or change the keys in Theme settings):

| Key | Use |
| --- | --- |
| `ingredients` | Ingredients |
| `allergens` | Allergen information |
| `net_weight` | Net weight |
| `shelf_life` | Shelf life |
| `origin` | Origin |
| `shipping_information` | Shipping information |
| `maker_name` | Maker name |

Empty metafields stay hidden. Do not fill them with claims the maker has not supplied.

## Content the merchant must add

The theme does not ship customer reviews, founder biography, maker histories, certifications, or product claims.

- Founder story: paste the founder’s words in the Founder story section.
- Makers: add approved profiles as blocks.
- Reviews: add permitted reviews, or connect a reviews app.
- City collections: create collections such as `lucknow` and assign them on the homepage city blocks.
- Tasting boxes: create a `tasting-boxes` collection.

## Meta Pixel

Add the Pixel ID in Theme settings. The theme then sends PageView, ViewContent, AddToCart, and InitiateCheckout.

## Local preview

The preview is a Liquid renderer with sample catalog data. It is not a Shopify store and it does not take payment.

```bash
cd bite-yatra
npm install
npm run preview
```

Open `http://127.0.0.1:4177`.

`npm run build:preview` writes a static copy of that preview to `../bite-yatra-preview`. The static copy keeps its sample cart in the browser and does not send form submissions. Rebuild it after changing the theme.

## Upload to Shopify

Zip the theme folders (`assets`, `config`, `layout`, `locales`, `sections`, `snippets`, `templates`) and upload the zip in Shopify admin under Online Store → Themes. Leave `preview/` and `node_modules` out of the zip.

See `docs/MISSION25.md` for the reusable brand architecture.
