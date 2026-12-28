# Priya Badal Home

Interior products website with categories, prices, photo uploads, and an AI room guide.

## Features

- **Shop** — categories & subcategories with product photos and INR prices
- **Product pages** — details, price, related pieces
- **AI Interior Guide** — chat board that suggests products for a room/style/budget
- **Visualise AI** — upload a room photo, pick a Priyabadal Homes product + colour, generate a product-referenced preview
- **Add Product** — upload a photograph (or paste image URL), set category, subcategory, and price

## Develop

```bash
npm install
npm run dev
```

### AI Interior Studio and Visualise AI (OpenAI / ChatGPT)

1. Get a key at https://platform.openai.com/api-keys
2. Either:
   - Paste it in **/ai-admin** (owner PIN), or
   - Put `OPENAI_API_KEY=...` in `.env` and restart `npm run dev` / `npm run preview`
3. Open **/interior-ai** to upload a room photo and get a design, dimensions and a tentative price.

The AI endpoints run inside the Vite dev and preview server. Order requests from **/confirm-order** appear in **/ai-admin**.

## Build

```bash
npm run build
npm run preview
```
