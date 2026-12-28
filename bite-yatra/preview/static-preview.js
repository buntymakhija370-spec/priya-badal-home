(function () {
  var products = window.BiteYatraPreviewProducts || [];
  var storageKey = "bite-yatra-preview-cart";
  var nativeFetch = window.fetch.bind(window);

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function money(cents) {
    return "₹" + (Number(cents || 0) / 100).toFixed(2);
  }

  function findProduct(id) {
    return products.find(function (product) {
      return String(product.variantId) === String(id);
    });
  }

  function readLines() {
    try {
      var lines = JSON.parse(window.localStorage.getItem(storageKey) || "[]");
      return Array.isArray(lines)
        ? lines.filter(function (line) {
            return findProduct(line.id) && Number(line.quantity) > 0;
          })
        : [];
    } catch {
      return [];
    }
  }

  function writeLines(lines) {
    var next = lines.filter(function (line) {
      return Number(line.quantity) > 0;
    });
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
    return next;
  }

  function cart() {
    var items = readLines().map(function (line) {
      var product = findProduct(line.id);
      var quantity = Number(line.quantity);
      return {
        key: String(product.variantId),
        id: product.variantId,
        variant_id: product.variantId,
        quantity: quantity,
        product_title: product.title,
        url: product.url,
        image: product.image,
        price: product.price,
        final_price: product.price,
        final_line_price: product.price * quantity,
      };
    });
    return {
      items: items,
      item_count: items.reduce(function (sum, item) {
        return sum + item.quantity;
      }, 0),
      total_price: items.reduce(function (sum, item) {
        return sum + item.final_line_price;
      }, 0),
    };
  }

  function json(body, status) {
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: status || 200,
        headers: { "Content-Type": "application/json" },
      })
    );
  }

  window.fetch = function (input, init) {
    var url = new URL(typeof input === "string" ? input : input.url, window.location.href);
    if (url.origin !== window.location.origin) return nativeFetch(input, init);

    if (url.pathname === "/cart.js") return json(cart());

    if (url.pathname === "/cart/add.js") {
      var body = init && init.body;
      var id = body && body.get ? body.get("id") : null;
      var quantity = Math.max(1, Number((body && body.get && body.get("quantity")) || 1));
      var product = findProduct(id);
      if (!product || !product.available) return json({ description: "Unavailable" }, 422);
      var lines = readLines();
      var existing = lines.find(function (line) {
        return String(line.id) === String(product.variantId);
      });
      if (existing) existing.quantity = Number(existing.quantity) + quantity;
      else lines.push({ id: product.variantId, quantity: quantity });
      writeLines(lines);
      return json({
        id: product.variantId,
        variant_id: product.variantId,
        quantity: quantity,
        product_title: product.title,
        price: product.price,
        final_price: product.price,
      });
    }

    if (url.pathname === "/cart/change.js") {
      var change = JSON.parse((init && init.body) || "{}");
      writeLines(
        readLines().map(function (line) {
          return String(line.id) === String(change.id)
            ? { id: line.id, quantity: Math.max(0, Number(change.quantity) || 0) }
            : line;
        })
      );
      return json(cart());
    }

    if (url.pathname === "/recommendations/products") {
      return Promise.resolve(new Response("", { status: 200 }));
    }

    return nativeFetch(input, init);
  };

  function renderCartPage() {
    var mount = document.querySelector(".cart-page .page-width");
    if (!mount) return;
    var current = cart();
    if (!current.items.length) {
      mount.innerHTML =
        "<h1>Your cart</h1>" +
        '<p class="empty-state">Your cart is empty.</p>' +
        '<p><a class="button" href="/collections/all">Continue shopping</a></p>';
      return;
    }
    var rows = current.items
      .map(function (item) {
        var key = escapeHtml(item.key);
        return (
          "<tr><td><a href=\"" +
          escapeHtml(item.url) +
          '">' +
          escapeHtml(item.product_title) +
          "</a><p>" +
          money(item.final_price) +
          "</p></td><td>" +
          '<label class="visually-hidden" for="Updates-' +
          key +
          '">Quantity</label>' +
          '<input id="Updates-' +
          key +
          '" type="number" min="0" inputmode="numeric" data-preview-line="' +
          key +
          '" value="' +
          item.quantity +
          '">' +
          '<p><button class="button button--small button--secondary" type="button" data-preview-remove="' +
          key +
          '">Remove</button></p></td><td>' +
          money(item.final_line_price) +
          "</td></tr>"
        );
      })
      .join("");
    mount.innerHTML =
      "<h1>Your cart</h1>" +
      '<form id="CartForm" action="/cart" method="post">' +
      '<table class="cart-table"><caption class="visually-hidden">Your cart</caption>' +
      '<thead><tr><th scope="col">Product</th><th scope="col">Quantity</th><th scope="col">Total</th></tr></thead>' +
      "<tbody>" +
      rows +
      "</tbody></table>" +
      '<div class="field"><label for="CartNote">Order note</label><textarea id="CartNote" name="note" rows="3"></textarea></div>' +
      "<p><strong>Subtotal:</strong> " +
      money(current.total_price) +
      "</p>" +
      '<p class="lede">Taxes and shipping are calculated at checkout.</p>' +
      '<p class="hero__actions">' +
      '<button class="button button--secondary" type="submit" name="update">Update cart</button>' +
      '<button class="button" type="submit" name="checkout" data-checkout>Checkout</button>' +
      "</p></form>";
  }

  function syncCount() {
    var count = cart().item_count;
    document.querySelectorAll("[data-cart-count]").forEach(function (node) {
      node.textContent = String(count);
      node.hidden = count < 1;
    });
  }

  function renderSearch() {
    var page = document.querySelector(".search-page .page-width");
    var source = document.getElementById("preview-search-cards");
    if (!page || !source) return;
    var terms = (new URLSearchParams(window.location.search).get("q") || "").trim();
    var input = document.getElementById("SearchInput");
    if (input) input.value = terms;
    if (!terms) return;
    var needle = terms.toLowerCase();
    var cards = Array.prototype.filter.call(source.content.querySelectorAll(".product-card"), function (card) {
      var title = card.querySelector(".product-card__title");
      return title && title.textContent.toLowerCase().indexOf(needle) !== -1;
    });
    var status = document.createElement("p");
    if (!cards.length) {
      status.className = "empty-state";
      status.textContent = "No products matched that search.";
      page.appendChild(status);
      return;
    }
    status.className = "lede";
    status.textContent = cards.length + (cards.length === 1 ? " result" : " results") + " for “" + terms + "”";
    var grid = document.createElement("div");
    grid.className = "product-grid";
    cards.forEach(function (card) {
      grid.appendChild(document.importNode(card, true));
    });
    page.appendChild(status);
    page.appendChild(grid);
  }

  document.addEventListener("click", function (event) {
    var remove = event.target.closest("[data-preview-remove]");
    if (!remove) return;
    var key = remove.getAttribute("data-preview-remove");
    writeLines(
      readLines().filter(function (line) {
        return String(line.id) !== key;
      })
    );
    renderCartPage();
    syncCount();
  });

  document.addEventListener("submit", function (event) {
    var form = event.target;
    var action = form.getAttribute("action") || "";
    if (form.id === "CartForm") {
      event.preventDefault();
      writeLines(
        Array.prototype.map.call(form.querySelectorAll("[data-preview-line]"), function (input) {
          return { id: Number(input.getAttribute("data-preview-line")), quantity: Math.max(0, Number(input.value) || 0) };
        })
      );
      if (event.submitter && event.submitter.name === "checkout") {
        window.location.href = "/checkout";
        return;
      }
      renderCartPage();
      syncCount();
      return;
    }
    if (action === "/contact") {
      event.preventDefault();
      var status = form.querySelector("[data-preview-status]");
      if (!status) {
        status = document.createElement("p");
        status.className = "form-status";
        status.setAttribute("role", "status");
        status.setAttribute("data-preview-status", "");
        form.appendChild(status);
      }
      status.textContent = form.classList.contains("newsletter-form")
        ? "Thank you for subscribing. This preview does not store your email."
        : "Thank you. This preview does not send your message.";
      form.reset();
    }
  });

  document.addEventListener("DOMContentLoaded", function () {
    renderCartPage();
    renderSearch();
    var total = document.querySelector("[data-preview-total]");
    if (total) total.textContent = money(cart().total_price);
  });
})();
