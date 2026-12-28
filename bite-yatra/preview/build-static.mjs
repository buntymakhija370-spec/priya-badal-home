import { spawn } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "..", "bite-yatra-preview");
const catalog = JSON.parse(await readFile(join(root, "preview/catalog.json"), "utf8"));
const port = Number(process.env.BUILD_PORT || 4188);
const base = `http://127.0.0.1:${port}`;

const server = spawn(process.execPath, [join(root, "preview/server.mjs")], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdio: ["ignore", "pipe", "inherit"],
});

await new Promise((resolve, reject) => {
  server.stdout.on("data", (chunk) => {
    if (String(chunk).includes("theme preview")) resolve();
  });
  server.on("exit", (code) => reject(new Error(`Preview server exited with ${code}`)));
});

async function get(path) {
  const response = await fetch(base + path);
  if (!response.ok && response.status !== 404) throw new Error(`${path} returned ${response.status}`);
  return response.text();
}

function prepare(html, extra = "") {
  return html
    .replaceAll(base, "")
    .replace(/<link rel="canonical"[^>]*>\n?/, "")
    .replace(/<meta property="og:url"[^>]*>\n?/, "")
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/g, "")
    .replace(
      "</head>",
      '<meta name="robots" content="noindex, nofollow">\n' +
        '<script src="/preview-assets/preview-catalog.js"></script>\n' +
        '<script src="/preview-assets/static-preview.js"></script>\n</head>'
    )
    .replace("</body>", `${extra}</body>`);
}

async function writePage(route, html) {
  const file = route === "/" ? join(out, "index.html") : join(out, route.slice(1), "index.html");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
}

try {
  await rm(out, { recursive: true, force: true });
  await mkdir(join(out, "preview-assets"), { recursive: true });
  await cp(join(root, "assets"), join(out, "assets"), { recursive: true });

  for (const name of new Set(catalog.products.map((product) => product.image.split("/").pop()))) {
    await cp(join(root, "preview", name), join(out, "preview-assets", name));
  }
  await cp(join(root, "preview/static-preview.js"), join(out, "preview-assets/static-preview.js"));

  const products = catalog.products.map((product) => ({
    variantId: product.id * 10 + 1,
    title: product.title,
    url: `/products/${product.handle}`,
    image: product.image,
    price: product.price,
    available: product.available,
  }));
  await writeFile(
    join(out, "preview-assets/preview-catalog.js"),
    `window.BiteYatraPreviewProducts = ${JSON.stringify(products).replace(/</g, "\\u003c")};\n`
  );

  const routes = [
    "/",
    "/collections",
    "/cart",
    ...catalog.collections.map((collection) => `/collections/${collection.handle}`),
    ...catalog.products.map((product) => `/products/${product.handle}`),
    ...Object.keys(catalog.pages).map((handle) => `/pages/${handle}`),
  ];
  for (const route of routes) await writePage(route, prepare(await get(route)));

  const all = await get("/collections/all");
  const cards = all.match(/<article class="product-card">[\s\S]*?<\/article>/g) || [];
  if (cards.length !== catalog.products.length) throw new Error("Could not collect search cards");
  await writePage(
    "/search",
    prepare(await get("/search"), `<template id="preview-search-cards">${cards.join("")}</template>`)
  );

  const account = (await get("/pages/about")).replace(
    /<section class="page-content">[\s\S]*?<\/section>/,
    '<section class="page-content"><div class="page-width"><h1>Account</h1>' +
      '<p class="lede">Customer accounts and order history are handled by Shopify on the live store. This preview does not collect sign-in details.</p>' +
      '<p><a class="button" href="/collections/all">Continue shopping</a></p></div></section>'
  );
  const accountPage = prepare(account.replace(/<title>[\s\S]*?<\/title>/, "<title>Account</title>"));
  await writePage("/account", accountPage);
  await writePage("/account/login", accountPage);

  const checkout = (await get("/checkout"))
    .replace("</title>", '</title><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">')
    .replace("This local preview stops before payment.", "This preview stops before payment.")
    .replace(/Preview cart total: [^<]*/, 'Preview cart total: <span data-preview-total>₹0.00</span>');
  await writePage("/checkout", prepare(checkout));

  await writeFile(join(out, "404.html"), prepare(await get("/missing-page")));
  await writeFile(join(out, "robots.txt"), "User-agent: *\nDisallow: /\n");
  console.log(`Static preview written to ${out}`);
} finally {
  server.kill();
}
