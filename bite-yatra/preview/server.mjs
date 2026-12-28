import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { Liquid } from "liquidjs";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const catalog = JSON.parse(await readFile(join(root, "preview/catalog.json"), "utf8"));
const settingsData = JSON.parse(await readFile(join(root, "config/settings_data.json"), "utf8"));
const locales = JSON.parse(await readFile(join(root, "locales/en.default.json"), "utf8"));
const settings = settingsData.current;

const engine = new Liquid({
  root: [join(root, "snippets"), join(root, "sections")],
  extname: ".liquid",
  cache: false,
  jsTruthy: false,
});

const mime = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

function money(cents) {
  const amount = (Number(cents || 0) / 100).toFixed(2);
  return `₹${amount}`;
}

function imageObject(src, alt) {
  return {
    src,
    url: src,
    alt: alt || "",
    width: 640,
    height: 640,
    aspect_ratio: 1,
    preview_image: null,
  };
}

function metafieldMap(values) {
  const mapped = {};
  for (const [key, value] of Object.entries(values || {})) {
    mapped[key] = { value, type: "multi_line_text_field" };
  }
  return { custom: mapped };
}

function productDrop(raw, withCollectionProducts = false) {
  const image = imageObject(raw.image, raw.title);
  image.preview_image = image;
  const variant = {
    id: raw.id * 10 + 1,
    title: "Default Title",
    sku: `SAMPLE-${raw.id}`,
    price: raw.price,
    compare_at_price: raw.compare_at_price || 0,
    available: raw.available,
    inventory_management: "shopify",
    inventory_quantity: raw.inventory_quantity,
    options: ["Default Title"],
    option1: "Default Title",
  };
  const collections = raw.collections.map((handle) => collectionDrop(handle, withCollectionProducts));
  return {
    id: raw.id,
    handle: raw.handle,
    title: raw.title,
    vendor: raw.vendor,
    description: raw.description,
    url: `/products/${raw.handle}`,
    available: raw.available,
    price: raw.price,
    compare_at_price: raw.compare_at_price || 0,
    price_varies: false,
    has_only_default_variant: true,
    featured_image: image,
    images: [image],
    media: [{ ...image, id: raw.id, media_type: "image", preview_image: image }],
    variants: [variant],
    selected_or_first_available_variant: variant,
    options_with_values: [],
    metafields: metafieldMap(raw.metafields),
    collections,
    object_type: "product",
  };
}

function collectionDrop(handle, withProducts = true) {
  const raw = catalog.collections.find((item) => item.handle === handle) || {
    handle,
    title: handle,
    description: "",
  };
  const products = withProducts
    ? catalog.products.filter((product) => product.collections.includes(handle)).map((product) => productDrop(product))
    : [];
  return {
    handle: raw.handle,
    title: raw.title,
    description: raw.description,
    url: raw.handle === "all" ? "/collections/all" : `/collections/${raw.handle}`,
    image: null,
    products,
    products_count: catalog.products.filter((product) => product.collections.includes(handle)).length,
  };
}

function allCollections() {
  return catalog.collections.map((item) => collectionDrop(item.handle));
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (!key) continue;
    out[key] = decodeURIComponent(rest.join("="));
  }
  return out;
}

function readCart(req) {
  try {
    return JSON.parse(parseCookies(req.headers.cookie).by_cart || "[]");
  } catch {
    return [];
  }
}

function cartDrop(lines) {
  const items = lines.map((line) => {
    const raw = catalog.products.find((product) => product.id * 10 + 1 === Number(line.id));
    const product = productDrop(raw);
    const quantity = Number(line.quantity);
    return {
      key: String(line.id),
      id: Number(line.id),
      variant_id: Number(line.id),
      quantity,
      product,
      product_title: product.title,
      url: product.url,
      image: product.featured_image.src,
      final_price: product.price,
      final_line_price: product.price * quantity,
      variant: product.selected_or_first_available_variant,
      url_to_remove: `/cart/change?id=${line.id}&quantity=0`,
    };
  });
  const item_count = items.reduce((sum, item) => sum + item.quantity, 0);
  const total_price = items.reduce((sum, item) => sum + item.final_line_price, 0);
  return {
    items,
    item_count,
    total_price,
    note: "",
    currency: { iso_code: "INR" },
  };
}

function cartJson(cart) {
  return {
    item_count: cart.item_count,
    total_price: cart.total_price,
    items: cart.items.map((item) => ({
      key: item.key,
      id: item.id,
      variant_id: item.variant_id,
      quantity: item.quantity,
      product_title: item.product_title,
      url: item.url,
      image: item.image,
      final_price: item.final_price,
      final_line_price: item.final_line_price,
      price: item.final_price,
    })),
  };
}

function findProductByVariant(id) {
  return catalog.products.find((product) => product.id * 10 + 1 === Number(id));
}

function translate(key, vars = {}) {
  const parts = String(key).split(".");
  let value = locales;
  for (const part of parts) value = value?.[part];
  if (value && typeof value === "object") {
    const count = Number(vars.count);
    value = count === 1 ? value.one : value.other;
  }
  let text = String(value ?? key);
  for (const [name, replacement] of Object.entries(vars)) {
    text = text.replaceAll(`{{ ${name} }}`, String(replacement)).replaceAll(`{{${name}}}`, String(replacement));
  }
  return text;
}

function resolveCollectionSetting(value) {
  if (!value) return null;
  if (typeof value === "object" && value.handle) return collectionDrop(value.handle);
  return collectionDrop(String(value));
}

function resolveMenu(handle) {
  const menus = {
    "main-menu": [
      { title: "Shop", url: "/collections/all" },
      { title: "Cities", url: "/collections" },
      { title: "Tasting boxes", url: "/collections/tasting-boxes" },
      { title: "About", url: "/pages/about" },
    ],
    footer: [
      { title: "Shop", url: "/collections/all" },
      { title: "Shipping", url: "/pages/shipping" },
      { title: "Contact", url: "/pages/contact" },
    ],
  };
  return { handle, links: menus[handle] || menus["main-menu"] };
}

engine.registerFilter("asset_url", (file) => `/assets/${file}`);
engine.registerFilter("stylesheet_tag", (url) => `<link rel="stylesheet" href="${url}">`);
engine.registerFilter("script_tag", (url) => `<script src="${url}" defer></script>`);
engine.registerFilter("money", (value) => money(value));
engine.registerFilter("money_without_currency", (value) => (Number(value || 0) / 100).toFixed(2));
engine.registerFilter("t", (key, ...args) => {
  const vars = {};
  for (const arg of args) {
    if (Array.isArray(arg) && arg.length === 2) vars[arg[0]] = arg[1];
    else if (arg && typeof arg === "object") Object.assign(vars, arg);
  }
  return translate(key, vars);
});
engine.registerFilter("image_url", (image) => {
  if (!image) return "";
  if (typeof image === "string") return image;
  return image.src || image.url || "";
});
engine.registerFilter("image_tag", (url, ...args) => {
  const opts = {};
  for (const arg of args) {
    if (Array.isArray(arg) && arg.length === 2) opts[arg[0]] = arg[1];
    else if (arg && typeof arg === "object") Object.assign(opts, arg);
  }
  const src = typeof url === "string" ? url : url?.src || "";
  const alt = opts.alt ?? "";
  const loading = opts.loading || "lazy";
  return `<img src="${src}" alt="${String(alt).replaceAll('"', "&quot;")}" loading="${loading}">`;
});
engine.registerFilter("media_tag", (media) => {
  const src = media?.src || "";
  return `<img src="${src}" alt="${media?.alt || ""}">`;
});
engine.registerFilter("payment_button", () => "");
engine.registerFilter("default_errors", () => "Please check the form and try again.");
engine.registerFilter("format_code", (code) => code);
engine.registerFilter("json", (value) => JSON.stringify(value ?? null));
engine.registerFilter("handle", (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
);

function swallowTag(name) {
  engine.registerTag(name, {
    parse(tagToken, remainTokens) {
      this.tokens = [];
      const stream = this.liquid.parser.parseStream(remainTokens);
      stream
        .on("tag:end" + name, () => stream.stop())
        .on("template", (token) => this.tokens.push(token))
        .on("end", () => {
          throw new Error(`Unclosed ${name}`);
        });
      stream.start();
    },
    render() {
      return "";
    },
  });
}

swallowTag("schema");
swallowTag("javascript");

engine.registerTag("style", {
  parse(tagToken, remainTokens) {
    this.tokens = [];
    const stream = this.liquid.parser.parseStream(remainTokens);
    stream
      .on("tag:endstyle", () => stream.stop())
      .on("template", (token) => this.tokens.push(token))
      .on("end", () => {
        throw new Error("Unclosed style");
      });
    stream.start();
  },
  *render(ctx, emitter) {
    emitter.write("<style>");
    yield this.liquid.renderer.renderTemplates(this.tokens, ctx, emitter);
    emitter.write("</style>");
  },
});

engine.registerTag("form", {
  parse(tagToken, remainTokens) {
    this.args = tagToken.args;
    this.templates = [];
    const stream = this.liquid.parser.parseStream(remainTokens);
    stream
      .on("tag:endform", () => stream.stop())
      .on("template", (token) => this.templates.push(token))
      .on("end", () => {
        throw new Error("Unclosed form");
      });
    stream.start();
  },
  *render(ctx, emitter) {
    const typeMatch = this.args.match(/['"]([^'"]+)['"]/);
    const type = typeMatch ? typeMatch[1] : this.args.split(",")[0].trim();
    const classMatch = this.args.match(/class:\s*'([^']+)'/);
    const extra = [];
    if (this.args.includes("data-product-form")) extra.push("data-product-form");
    if (this.args.includes("data-main-product-form")) extra.push("data-main-product-form");
    let action = "/contact";
    let method = "post";
    if (type === "product") action = "/cart/add";
    if (type === "cart") action = "/cart";
    if (type === "customer" || type === "contact" || type === "create_customer" || type === "customer_login") {
      action = type === "customer" || type === "contact" ? "/contact" : "/account";
    }
    if (type === "storefront_password") action = "/password";
    const cls = classMatch ? ` class="${classMatch[1]}"` : "";
    emitter.write(`<form method="${method}" action="${action}"${cls} ${extra.join(" ")} accept-charset="UTF-8">`);
    yield this.liquid.renderer.renderTemplates(this.templates, ctx, emitter);
    emitter.write("</form>");
  },
});

engine.registerTag("paginate", {
  parse(tagToken, remainTokens) {
    this.args = tagToken.args;
    this.templates = [];
    const stream = this.liquid.parser.parseStream(remainTokens);
    stream
      .on("tag:endpaginate", () => stream.stop())
      .on("template", (token) => this.templates.push(token))
      .on("end", () => {
        throw new Error("Unclosed paginate");
      });
    stream.start();
  },
  *render(ctx, emitter) {
    const match = this.args.match(/^(.*)\s+by\s+(\d+)/);
    const collectionExpr = match ? match[1].trim() : this.args;
    const perPage = match ? Number(match[2]) : 12;
    const list = ctx.get(collectionExpr.split("."));
    const items = Array.isArray(list) ? list : [];
    const paginate = {
      pages: Math.max(1, Math.ceil(items.length / perPage)),
      current_page: 1,
      previous: null,
      next: null,
      items: items.length,
    };
    const scope = {};
    scope[collectionExpr] = items.slice(0, perPage);
    ctx.push({ paginate, ...scope });
    yield this.liquid.renderer.renderTemplates(this.templates, ctx, emitter);
    ctx.pop();
  },
});

async function renderSection(type, sectionConfig, baseContext) {
  const file = await readFile(join(root, "sections", `${type}.liquid`), "utf8");
  const settingsResolved = { ...(sectionConfig.settings || {}) };
  if (settingsResolved.collection) {
    settingsResolved.collection = resolveCollectionSetting(settingsResolved.collection);
  }
  if (settingsResolved.menu) {
    settingsResolved.menu = resolveMenu(settingsResolved.menu);
  }
  const blocks = (sectionConfig.block_order || Object.keys(sectionConfig.blocks || {})).map((id) => {
    const block = sectionConfig.blocks[id];
    const blockSettings = { ...(block.settings || {}) };
    if (blockSettings.collection) blockSettings.collection = resolveCollectionSetting(blockSettings.collection);
    return {
      id,
      type: block.type,
      settings: blockSettings,
      shopify_attributes: "",
    };
  });
  const section = {
    id: sectionConfig.id || type,
    settings: settingsResolved,
    blocks,
  };
  const context = { ...baseContext, section };
  return engine.parseAndRender(file, context, { globals: context });
}

async function renderGroup(name, baseContext) {
  const group = JSON.parse(await readFile(join(root, "sections", `${name}.json`), "utf8"));
  let html = "";
  for (const id of group.order) {
    html += await renderSection(group.sections[id].type, { ...group.sections[id], id }, baseContext);
  }
  return html;
}

async function renderTemplate(templateName, baseContext) {
  if (templateName === "gift_card") {
    const file = await readFile(join(root, "templates/gift_card.liquid"), "utf8");
    return engine.parseAndRender(file, baseContext, { globals: baseContext });
  }
  const file = await readFile(join(root, "templates", `${templateName}.json`), "utf8");
  const template = JSON.parse(file);
  let html = "";
  for (const id of template.order) {
    html += await renderSection(template.sections[id].type, { ...template.sections[id], id }, baseContext);
  }
  return { html, layout: template.layout || "theme" };
}

function baseContext(req, extras = {}) {
  const cart = cartDrop(readCart(req));
  const url = new URL(req.url, "http://127.0.0.1");
  const origin = `http://${req.headers.host || "127.0.0.1"}`;
  return {
    settings,
    shop: {
      name: settings.brand_name,
      url: origin,
      currency: "INR",
      money_format: "₹{{amount}}",
    },
    cart,
    request: { locale: { iso_code: "en" }, path: url.pathname },
    routes: {
      root_url: "/",
      cart_url: "/cart",
      cart_add_url: "/cart/add",
      cart_change_url: "/cart/change",
      cart_update_url: "/cart/update",
      search_url: "/search",
      account_url: "/account/login",
      account_login_url: "/account/login",
      account_register_url: "/account/register",
      account_logout_url: "/account/logout",
      collections_url: "/collections",
      all_products_collection_url: "/collections/all",
      product_recommendations_url: "/recommendations/products",
    },
    collections: allCollections(),
    canonical_url: `${origin}${url.pathname}`,
    page_title: settings.brand_name,
    page_description: settings.seo_home_description,
    content_for_header: "",
    template: { name: extras.templateName || "index" },
    form: {
      posted_successfully:
        url.searchParams.get("customer_posted") === "true" || url.searchParams.get("contact_posted") === "true",
      "posted_successfully?":
        url.searchParams.get("customer_posted") === "true" || url.searchParams.get("contact_posted") === "true",
      errors: null,
    },
    recommendations: { performed: false, products: [], products_count: 0 },
    customer: { orders: [] },
    blog: { title: "Journal", articles: [] },
    ...extras,
  };
}

async function renderPage(req, res, templateName, extras = {}, status = 200) {
  const context = baseContext(req, { ...extras, templateName });
  const rendered = await renderTemplate(templateName, context);
  const layoutName = rendered.layout || "theme";
  const layout = await readFile(join(root, "layout", `${layoutName}.liquid`), "utf8");
  const header = layoutName === "theme" ? await renderGroup("header-group", context) : "";
  const footer = layoutName === "theme" ? await renderGroup("footer-group", context) : "";
  let drawer = "";
  if (layoutName === "theme" && settings.cart_type === "drawer") {
    drawer = await renderSection("cart-drawer", { id: "cart-drawer", settings: {} }, context);
  }
  const layoutWithSections = layout
    .replace("{% sections 'header-group' %}", header)
    .replace("{% sections 'footer-group' %}", footer)
    .replace("{% section 'cart-drawer' %}", drawer);
  const layoutContext = {
    ...context,
    content_for_layout: rendered.html || rendered,
  };
  let html = await engine.parseAndRender(layoutWithSections, layoutContext, { globals: layoutContext });
  if (layoutName === "theme") {
    html = html.replace(
      /<body([^>]*)>/,
      `<body$1><div class="preview-banner">Theme preview with sample catalog data. These items are not live Bite Yatra products, reviews, or maker claims.</div>`
    );
  }
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function parseBody(req, raw) {
  const type = req.headers["content-type"] || "";
  if (type.includes("application/json")) return JSON.parse(raw || "{}");
  if (type.includes("multipart/form-data")) {
    const boundary = type.split("boundary=")[1];
    const out = {};
    if (!boundary) return out;
    for (const part of raw.split(`--${boundary}`)) {
      const name = part.match(/name="([^"]+)"/);
      if (!name) continue;
      const chunks = part.split("\r\n\r\n");
      if (chunks.length < 2) continue;
      out[name[1]] = chunks[1].replace(/\r\n$/, "").replace(/\r\n--$/, "");
    }
    return out;
  }
  const params = new URLSearchParams(raw);
  return Object.fromEntries(params.entries());
}

function setCartCookie(res, lines) {
  res.setHeader("Set-Cookie", `by_cart=${encodeURIComponent(JSON.stringify(lines))}; Path=/; SameSite=Lax`);
}

function addToCart(lines, id, quantity) {
  const next = lines.map((line) => ({ ...line }));
  const existing = next.find((line) => Number(line.id) === Number(id));
  if (existing) existing.quantity += Number(quantity);
  else next.push({ id: Number(id), quantity: Number(quantity) });
  return next.filter((line) => line.quantity > 0);
}

async function serveFile(res, filePath) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not file");
    const body = await readFile(filePath);
    res.writeHead(200, { "Content-Type": mime[extname(filePath)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const path = url.pathname;

    if (path.startsWith("/assets/")) {
      return serveFile(res, join(root, "assets", normalize(path.slice("/assets/".length))));
    }
    if (path.startsWith("/preview-assets/")) {
      return serveFile(res, join(root, "preview", normalize(path.slice("/preview-assets/".length))));
    }

    if (path === "/cart.js") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(cartJson(cartDrop(readCart(req)))));
      return;
    }

    if ((path === "/cart/add" || path === "/cart/add.js") && req.method === "POST") {
      const body = parseBody(req, await readBody(req));
      const product = findProductByVariant(body.id);
      if (!product || !product.available) {
        res.writeHead(422, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ description: "Unavailable" }));
        return;
      }
      const lines = addToCart(readCart(req), body.id, body.quantity || 1);
      setCartCookie(res, lines);
      const wantsJson = path.endsWith(".js") || String(req.headers.accept || "").includes("application/json");
      if (wantsJson) {
        const drop = productDrop(product);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            id: drop.selected_or_first_available_variant.id,
            variant_id: drop.selected_or_first_available_variant.id,
            quantity: Number(body.quantity || 1),
            product_title: drop.title,
            price: drop.price,
            final_price: drop.price,
          })
        );
        return;
      }
      res.writeHead(302, { Location: "/cart" });
      res.end();
      return;
    }

    if ((path === "/cart/change" || path === "/cart/change.js") && (req.method === "POST" || req.method === "GET")) {
      const body = req.method === "POST" ? parseBody(req, await readBody(req)) : Object.fromEntries(url.searchParams);
      const lines = readCart(req)
        .map((line) =>
          String(line.id) === String(body.id) || String(line.id) === String(body.line)
            ? { ...line, quantity: Number(body.quantity) }
            : line
        )
        .filter((line) => line.quantity > 0);
      setCartCookie(res, lines);
      if (path.endsWith(".js") || req.method === "POST" && (req.headers.accept || "").includes("application/json")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(cartJson(cartDrop(lines))));
        return;
      }
      res.writeHead(302, { Location: "/cart" });
      res.end();
      return;
    }

    if (path === "/cart" && req.method === "POST") {
      const body = parseBody(req, await readBody(req));
      if (body.checkout !== undefined) {
        res.writeHead(302, { Location: "/checkout" });
        res.end();
        return;
      }
      res.writeHead(302, { Location: "/cart" });
      res.end();
      return;
    }

    if (path === "/contact" && req.method === "POST") {
      const referer = req.headers.referer || "/";
      const next = new URL(referer, "http://127.0.0.1");
      next.searchParams.set("customer_posted", "true");
      res.writeHead(302, { Location: next.pathname + next.search });
      res.end();
      return;
    }

    if (path === "/checkout") {
      const cart = cartDrop(readCart(req));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Checkout preview · Bite Yatra</title><link rel="stylesheet" href="/assets/theme.css"><style>:root{--color-background:#F6F0E6;--color-surface:#FFF9F2;--color-text:#1C2420;--color-muted:#5C564E;--color-primary:#B8432F;--color-primary-text:#FFF9F2;--color-secondary:#1C3A30;--color-accent:#C4922A;--color-border:#E2D6C6;--font-heading:Fraunces,Georgia,serif;--font-body:"Source Sans 3",sans-serif}</style></head><body><main class="page-content"><div class="page-width"><p class="eyebrow">Preview only</p><h1>Shopify checkout</h1><p class="lede">This local preview stops before payment. On a live Shopify store, the Checkout button opens Shopify’s native checkout, which handles payment, inventory reservation, taxes, shipping, and order creation.</p><p>Preview cart total: ${money(cart.total_price)}</p><p><a class="button" href="/cart">Return to cart</a></p></div></main></body></html>`);
      return;
    }

    if (path === "/recommendations/products") {
      const productId = Number(url.searchParams.get("product_id"));
      const sectionId = url.searchParams.get("section_id") || "related";
      const raw = catalog.products.find((product) => product.id === productId);
      const product = raw ? productDrop(raw) : null;
      const related = catalog.products
        .filter((item) => item.id !== productId && raw && item.collections.some((handle) => raw.collections.includes(handle)))
        .slice(0, Number(url.searchParams.get("limit") || 4))
        .map((item) => productDrop(item));
      const context = baseContext(req, {
        templateName: "product",
        product,
        recommendations: { performed: true, products: related, products_count: related.length },
      });
      const html = await renderSection(
        "related-products",
        { id: sectionId, settings: { heading: "Related products", products_to_show: 4 } },
        context
      );
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    if (path === "/") return renderPage(req, res, "index", { page_title: settings.brand_name });

    if (path === "/collections") {
      return renderPage(req, res, "list-collections", { page_title: "Collections", template: { name: "list-collections" } });
    }

    if (path.startsWith("/collections/")) {
      const handle = path.split("/")[2];
      const collection = collectionDrop(handle);
      if (!catalog.collections.some((item) => item.handle === handle)) {
        return renderPage(req, res, "404", { page_title: "Page not found", template: { name: "404" } }, 404);
      }
      return renderPage(req, res, "collection", {
        collection,
        page_title: collection.title,
        page_description: collection.description,
        template: { name: "collection" },
      });
    }

    if (path.startsWith("/products/")) {
      const handle = path.split("/")[2];
      const raw = catalog.products.find((product) => product.handle === handle);
      if (!raw) return renderPage(req, res, "404", { page_title: "Page not found", template: { name: "404" } }, 404);
      const product = productDrop(raw, true);
      return renderPage(req, res, "product", {
        product,
        collection: product.collections[1] || product.collections[0],
        page_title: product.title,
        page_description: product.description,
        template: { name: "product" },
      });
    }

    if (path === "/cart") return renderPage(req, res, "cart", { page_title: "Cart", template: { name: "cart" } });

    if (path === "/search") {
      const terms = url.searchParams.get("q") || "";
      const results = terms
        ? catalog.products.filter((product) => product.title.toLowerCase().includes(terms.toLowerCase())).map((product) => productDrop(product))
        : [];
      return renderPage(req, res, "search", {
        page_title: "Search",
        template: { name: "search" },
        search: { performed: Boolean(terms), terms, results, results_count: results.length },
      });
    }

    if (path.startsWith("/pages/")) {
      const handle = path.split("/")[2];
      const page = catalog.pages[handle];
      if (!page) return renderPage(req, res, "404", { page_title: "Page not found" }, 404);
      const templateName = handle === "contact" ? "page.contact" : "page";
      return renderPage(req, res, templateName, {
        page,
        page_title: page.title,
        template: { name: "page" },
      });
    }

    if (path.startsWith("/account")) {
      const name = path.includes("register") ? "register" : path === "/account" ? "account" : "login";
      return renderPage(req, res, `customers/${name}`, { page_title: "Account", template: { name } });
    }

    if (path === "/password") {
      return renderPage(req, res, "password", { page_title: "Password", template: { name: "password" } });
    }

    return renderPage(req, res, "404", { page_title: "Page not found", template: { name: "404" } }, 404);
  } catch (error) {
    console.error(error);
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(String(error.stack || error));
  }
});

const port = Number(process.env.PORT || 4177);
server.listen(port, "127.0.0.1", () => {
  console.log(`Bite Yatra theme preview: http://127.0.0.1:${port}`);
});
