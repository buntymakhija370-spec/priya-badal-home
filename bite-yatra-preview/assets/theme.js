(function () {
  const config = window.BiteYatra || {};
  const routes = config.routes || {};

  function qs(sel, root) {
    return (root || document).querySelector(sel);
  }

  function qsa(sel, root) {
    return Array.from((root || document).querySelectorAll(sel));
  }

  function track(eventName, payload) {
    if (!config.pixelId || typeof window.fbq !== "function") return;
    window.fbq("track", eventName, payload || {});
  }

  function ajaxUrl(url, fallback) {
    const base = url || fallback;
    return base.endsWith(".js") ? base : base + ".js";
  }

  function formatMoney(cents) {
    const amount = (Number(cents) / 100).toFixed(2);
    const format = document.body.getAttribute("data-money-format") || "₹{{amount}}";
    return format
      .replace(/\{\{\s*amount\s*\}\}/, amount)
      .replace(/\{\{\s*amount_no_decimals\s*\}\}/, String(Math.round(Number(cents) / 100)))
      .replace(/\{\{\s*amount_with_comma_separator\s*\}\}/, amount.replace(".", ","));
  }

  async function fetchCart() {
    const response = await fetch(ajaxUrl(routes.cart, "/cart"), {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error("Cart request failed");
    return response.json();
  }

  function updateCartCount(count) {
    qsa("[data-cart-count]").forEach(function (node) {
      node.textContent = String(count);
      node.hidden = count < 1;
    });
  }

  function renderDrawer(cart) {
    const mount = qs("[data-cart-drawer-items]");
    const subtotal = qs("[data-cart-subtotal]");
    if (!mount) return;
    if (!cart.items.length) {
      mount.innerHTML = '<p class="empty-state">' + (mount.getAttribute("data-empty") || "Your cart is empty.") + "</p>";
    } else {
      mount.innerHTML = cart.items
        .map(function (item) {
          const image = item.image
            ? '<img src="' + item.image + '" alt="" width="72" height="72">'
            : "<span></span>";
          return (
            '<article class="cart-line">' +
            image +
            "<div><a href=\"" +
            item.url +
            '">' +
            item.product_title +
            "</a><p>" +
            formatMoney(item.final_line_price) +
            "</p><label class=\"visually-hidden\" for=\"qty-" +
            item.key +
            '">Quantity</label>' +
            '<input id="qty-' +
            item.key +
            '" data-cart-qty data-key="' +
            item.key +
            '" type="number" min="0" value="' +
            item.quantity +
            '">' +
            '<button type="button" class="button button--small button--secondary" data-cart-remove data-key="' +
            item.key +
            '">Remove</button></div></article>'
          );
        })
        .join("");
    }
    if (subtotal) subtotal.textContent = formatMoney(cart.total_price);
    updateCartCount(cart.item_count);
  }

  function openDrawer() {
    const drawer = qs("[data-cart-drawer]");
    if (!drawer) {
      window.location.href = routes.cart || "/cart";
      return;
    }
    drawer.hidden = false;
    document.body.style.overflow = "hidden";
    const closeBtn = qs("[data-cart-close]", drawer);
    if (closeBtn) closeBtn.focus();
  }

  function closeDrawer() {
    const drawer = qs("[data-cart-drawer]");
    if (!drawer) return;
    drawer.hidden = true;
    document.body.style.overflow = "";
  }

  async function refreshCart(open) {
    const cart = await fetchCart();
    renderDrawer(cart);
    updateCartCount(cart.item_count);
    if (open) openDrawer();
    return cart;
  }

  async function changeLine(key, quantity) {
    const response = await fetch(ajaxUrl(routes.cartChange, "/cart/change"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ id: key, quantity: quantity }),
    });
    if (!response.ok) throw new Error("Could not update cart");
    return response.json();
  }

  document.addEventListener("click", function (event) {
    const menuToggle = event.target.closest("[data-menu-toggle]");
    if (menuToggle) {
      const nav = qs("[data-mobile-nav]");
      const open = nav && !nav.classList.contains("is-open");
      if (nav) nav.classList.toggle("is-open", open);
      menuToggle.setAttribute("aria-expanded", open ? "true" : "false");
    }

    if (event.target.closest("[data-cart-open]")) {
      event.preventDefault();
      refreshCart(true).catch(function () {
        window.location.href = routes.cart || "/cart";
      });
    }

    if (event.target.closest("[data-cart-close]") || event.target.matches("[data-cart-backdrop]")) {
      closeDrawer();
    }

    const remove = event.target.closest("[data-cart-remove]");
    if (remove) {
      changeLine(remove.getAttribute("data-key"), 0)
        .then(function (cart) {
          renderDrawer(cart);
        })
        .catch(function () {});
    }

    const thumb = event.target.closest("[data-media-target]");
    if (thumb) {
      const id = thumb.getAttribute("data-media-target");
      qsa("[data-media-id]").forEach(function (figure) {
        const active = figure.getAttribute("data-media-id") === id;
        figure.hidden = !active;
        figure.classList.toggle("is-active", active);
      });
      qsa("[data-media-target]").forEach(function (button) {
        const active = button === thumb;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }

    const qtyBtn = event.target.closest("[data-qty-change]");
    if (qtyBtn) {
      const wrap = qtyBtn.closest("[data-qty]");
      const input = wrap && qs("input", wrap);
      if (input) {
        const next = Math.max(1, Number(input.value || 1) + Number(qtyBtn.getAttribute("data-qty-change")));
        input.value = String(next);
      }
    }
  });

  document.addEventListener("change", function (event) {
    if (event.target.matches("[data-cart-qty]")) {
      changeLine(event.target.getAttribute("data-key"), Number(event.target.value || 0))
        .then(renderDrawer)
        .catch(function () {});
    }

    if (event.target.matches("[data-variant-select]")) {
      const form = event.target.closest("form");
      const dataNode = qs("[data-variant-json]", form || document);
      if (!form || !dataNode) return;
      const variants = JSON.parse(dataNode.textContent);
      const selected = qsa("[data-variant-select]", form).map(function (select) {
        return select.value;
      });
      const match = variants.find(function (variant) {
        return variant.options.every(function (option, index) {
          return option === selected[index];
        });
      });
      const idInput = qs('input[name="id"]', form);
      const submit = qs("[data-add-button]", form);
      const price = qs("[data-product-price]");
      if (!match) {
        if (submit) {
          submit.disabled = true;
          submit.textContent = submit.getAttribute("data-unavailable") || "Unavailable";
        }
        return;
      }
      if (idInput) idInput.value = match.id;
      if (price) price.textContent = formatMoney(match.price);
      if (submit) {
        submit.disabled = !match.available;
        submit.textContent = match.available
          ? submit.getAttribute("data-available") || "Add to cart"
          : submit.getAttribute("data-sold-out") || "Sold out";
      }
      const stickyPrice = qs("[data-sticky-price]");
      const stickyButton = qs("[data-sticky-submit]");
      if (stickyPrice) stickyPrice.textContent = formatMoney(match.price);
      if (stickyButton) stickyButton.disabled = !match.available;
    }
  });

  document.addEventListener("submit", function (event) {
    const form = event.target.closest("[data-product-form]");
    if (!form) return;
    if (document.body.getAttribute("data-cart-type") !== "drawer") return;
    event.preventDefault();
    const submit = qs("[type='submit']", form);
    if (submit) submit.disabled = true;
    const body = new FormData(form);
    fetch(ajaxUrl(routes.cartAdd, "/cart/add"), {
      method: "POST",
      headers: { Accept: "application/json" },
      body: body,
    })
      .then(function (response) {
        if (!response.ok) throw new Error("Add to cart failed");
        return response.json();
      })
      .then(function (item) {
        track("AddToCart", {
          content_ids: [String(item.variant_id || item.id)],
          content_name: item.product_title,
          content_type: "product",
          value: Number(item.final_price || item.price || 0) / 100,
          currency: config.currency,
          quantity: item.quantity,
        });
        return refreshCart(true);
      })
      .catch(function () {
        window.location.href = routes.cart || "/cart";
      })
      .finally(function () {
        if (submit) submit.disabled = false;
      });
  });

  document.addEventListener("click", function (event) {
    const checkout = event.target.closest("[data-checkout]");
    if (!checkout) return;
    track("InitiateCheckout", { currency: config.currency });
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeDrawer();
  });

  const sticky = qs("[data-sticky-submit]");
  if (sticky) {
    sticky.addEventListener("click", function () {
      const form = qs("[data-product-form][data-main-product-form]");
      if (form) form.requestSubmit();
    });
  }

  const recommendations = qs("[data-product-recommendations]");
  if (recommendations && routes.recommendations) {
    const url =
      routes.recommendations +
      "?section_id=" +
      encodeURIComponent(recommendations.getAttribute("data-section-id")) +
      "&product_id=" +
      encodeURIComponent(recommendations.getAttribute("data-product-id")) +
      "&limit=4";
    fetch(url)
      .then(function (response) {
        return response.text();
      })
      .then(function (html) {
        const parsed = new DOMParser().parseFromString(html, "text/html");
        const next = parsed.querySelector("[data-product-recommendations]");
        if (next && next.innerHTML.trim()) recommendations.innerHTML = next.innerHTML;
      })
      .catch(function () {});
  }

  if (qs("[data-cart-count]")) {
    fetchCart()
      .then(function (cart) {
        updateCartCount(cart.item_count);
      })
      .catch(function () {});
  }
})();
