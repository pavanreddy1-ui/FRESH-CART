const STORAGE_KEY = "green-basket-store-v1";
const CUSTOMER_SESSION_KEY = "green-basket-customer-session";
const CURRENCY_LOCALE = "en-IN";
const CURRENCY_CODE = "INR";
const FREE_DELIVERY_THRESHOLD = 999;
const DELIVERY_FEE = 49;
const LEGACY_USD_TO_INR = 83.3;
let stateNeedsMigration = false;
const CATEGORIES = [
  { name: "All good things", emoji: "✳" },
  { name: "Fruit & veg", emoji: "🥑" },
  { name: "Bakery", emoji: "🥐" },
  { name: "Dairy & eggs", emoji: "🥛" },
  { name: "Pantry", emoji: "🫙" },
  { name: "Drinks", emoji: "🥤" },
];
const SEED_PRODUCTS = [
  { id: "p1", name: "Avocados, perfectly ripe", category: "Fruit & veg", price: 79, unit: "each", emoji: "🥑", badge: "RIPE & READY", stock: 34 },
  { id: "p2", name: "Strawberries, sweet & juicy", category: "Fruit & veg", price: 119, unit: "250 g punnet", emoji: "🍓", badge: "LOCAL PICK", stock: 18 },
  { id: "p3", name: "Sourdough, baked this morning", category: "Bakery", price: 180, unit: "loaf", emoji: "🍞", badge: "BAKED TODAY", stock: 12 },
  { id: "p4", name: "Free-range happy eggs", category: "Dairy & eggs", price: 96, unit: "dozen", emoji: "🥚", badge: "FREE RANGE", stock: 26 },
  { id: "p5", name: "Honeycrisp apples", category: "Fruit & veg", price: 35, unit: "each", emoji: "🍎", badge: "FARM FRESH", stock: 42 },
  { id: "p6", name: "Creamy oat milk", category: "Dairy & eggs", price: 220, unit: "1 L carton", emoji: "🥛", badge: "PLANT GOODNESS", stock: 20 },
  { id: "p7", name: "Golden Greek yogurt", category: "Dairy & eggs", price: 145, unit: "500 g tub", emoji: "🥣", badge: "CULTURED WELL", stock: 15 },
  { id: "p8", name: "Extra virgin olive oil", category: "Pantry", price: 699, unit: "500 ml bottle", emoji: "🫒", badge: "COLD PRESSED", stock: 9 },
  { id: "p9", name: "Little gem tomatoes", category: "Fruit & veg", price: 59, unit: "300 g pack", emoji: "🍅", badge: "VINE RIPENED", stock: 21 },
  { id: "p10", name: "Almond butter, smooth", category: "Pantry", price: 399, unit: "340 g jar", emoji: "🥜", badge: "JUST ALMONDS", stock: 11 },
  { id: "p11", name: "Cold-pressed orange juice", category: "Drinks", price: 189, unit: "750 ml bottle", emoji: "🍊", badge: "SQUEEZED FRESH", stock: 13 },
  { id: "p12", name: "Butter croissants", category: "Bakery", price: 129, unit: "4 pack", emoji: "🥐", badge: "BAKED TODAY", stock: 17 },
  { id: "p13", name: "Alphonso mangoes", category: "Fruit & veg", price: 249, unit: "500 g box", emoji: "🥭", badge: "SEASONAL PICK", stock: 25 },
  { id: "p14", name: "Fresh baby spinach", category: "Fruit & veg", price: 49, unit: "200 g bag", emoji: "🥬", badge: "FARM FRESH", stock: 30 },
  { id: "p15", name: "Bananas, naturally sweet", category: "Fruit & veg", price: 42, unit: "6 pieces", emoji: "🍌", badge: "EVERYDAY PICK", stock: 40 },
  { id: "p16", name: "Brown basmati rice", category: "Pantry", price: 165, unit: "1 kg bag", emoji: "🍚", badge: "WHOLEGRAIN", stock: 18 },
  { id: "p17", name: "Masala chai blend", category: "Drinks", price: 210, unit: "250 g pack", emoji: "🫖", badge: "SMALL BATCH", stock: 14 },
  { id: "p18", name: "Paneer, fresh & soft", category: "Dairy & eggs", price: 110, unit: "200 g pack", emoji: "🧀", badge: "MADE FRESH", stock: 19 },
  { id: "p19", name: "Multigrain sandwich bread", category: "Bakery", price: 75, unit: "400 g loaf", emoji: "🍞", badge: "BAKED TODAY", stock: 16 },
  { id: "p20", name: "Raw forest honey", category: "Pantry", price: 285, unit: "250 g jar", emoji: "🍯", badge: "PURE & NATURAL", stock: 12 },
  { id: "p21", name: "Tender coconut water", category: "Drinks", price: 65, unit: "330 ml bottle", emoji: "🥥", badge: "NO ADDED SUGAR", stock: 22 },
  { id: "p22", name: "Organic red onions", category: "Fruit & veg", price: 39, unit: "500 g bag", emoji: "🧅", badge: "ORGANIC", stock: 35 },
  { id: "p23", name: "Dark chocolate, 70%", category: "Pantry", price: 175, unit: "100 g bar", emoji: "🍫", badge: "RICH & SMOOTH", stock: 17 },
  { id: "p24", name: "Greek feta cheese", category: "Dairy & eggs", price: 195, unit: "200 g pack", emoji: "🧀", badge: "MEDITERRANEAN", stock: 10 },
];
const money = (amount) => new Intl.NumberFormat(CURRENCY_LOCALE, {
  style: "currency",
  currency: CURRENCY_CODE,
  minimumFractionDigits: 2,
}).format(Number(amount) || 0);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const needsCurrencyMigration = saved.currency !== CURRENCY_CODE;
    stateNeedsMigration = needsCurrencyMigration;
    const savedProducts = Array.isArray(saved.products) ? saved.products : [];
    const products = savedProducts.map((product) => ({
      ...product,
      price: needsCurrencyMigration
        ? Math.round(Number(product.price) * LEGACY_USD_TO_INR * 100) / 100
        : product.price,
    }));
    const existingProductIds = new Set(products.map((product) => product.id));
    if (needsCurrencyMigration) {
      products.push(...SEED_PRODUCTS.filter((product) => !existingProductIds.has(product.id)));
    }
    const orders = Array.isArray(saved.orders) ? saved.orders.map((order) => {
      if (!needsCurrencyMigration) return order;
      return {
        ...order,
        subtotal: Math.round(Number(order.subtotal || 0) * LEGACY_USD_TO_INR * 100) / 100,
        delivery: Math.round(Number(order.delivery || 0) * LEGACY_USD_TO_INR * 100) / 100,
        total: Math.round(Number(order.total || 0) * LEGACY_USD_TO_INR * 100) / 100,
        items: (order.items || []).map((item) => ({
          ...item,
          price: Math.round(Number(item.price || 0) * LEGACY_USD_TO_INR * 100) / 100,
        })),
      };
    }) : [];
    return {
      currency: CURRENCY_CODE,
      products: products.length ? products : structuredClone(SEED_PRODUCTS),
      cart: saved.cart && typeof saved.cart === "object" ? saved.cart : {},
      user: saved.user && typeof saved.user === "object" ? saved.user : null,
      addresses: Array.isArray(saved.addresses) ? saved.addresses : [],
      selectedAddressId: saved.selectedAddressId || "",
      orders,
      favorites: Array.isArray(saved.favorites) ? saved.favorites : [],
    };
  } catch (error) {
    console.error("Could not read saved Green Basket data:", error);
    return { currency: CURRENCY_CODE, products: structuredClone(SEED_PRODUCTS), cart: {}, user: null, addresses: [], selectedAddressId: "", orders: [], favorites: [] };
  }
}

const state = loadState();
let activeCategory = "All good things";
let searchTerm = "";
let checkoutAddressId = "";
let customerSessionReady = false;

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error("Could not save Green Basket data:", error);
    toast("Your browser could not save this change. Check available storage and try again.");
  }
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

function setCustomerSignedIn(user) {
  state.user = user;
  customerSessionReady = Boolean(user);
  if (user?.address) {
    const savedAddress = state.addresses.find((address) => address.id === user.address.id);
    if (savedAddress) Object.assign(savedAddress, user.address);
    else state.addresses.unshift(user.address);
    state.selectedAddressId = user.address.id;
  }
  document.body.classList.toggle("customer-locked", !customerSessionReady);
  document.getElementById("customerLoginPage").classList.toggle("hidden", customerSessionReady);
  renderHeader();
  renderOrders();
}

async function refreshCustomerOrders() {
  if (!customerSessionReady) return;
  const result = await apiRequest("/api/orders");
  state.orders = result.orders;
  persist();
  renderOrders();
}

async function startCustomerSession(path, body) {
  const result = await apiRequest(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (result.role === "admin") {
    window.location.assign("/admin");
    return;
  }
  setCustomerSignedIn(result.user);
  persist();
  renderHeader();
  try {
    const orderResponse = await apiRequest("/api/orders");
    state.orders = orderResponse.orders;
    renderOrders();
    persist();
  } catch (error) {
    console.error("Could not load customer orders:", error);
    toast(`Signed in, but orders could not load: ${error.message}`);
  }
  toast(`Welcome, ${result.user.name.split(" ")[0]}!`);
}

function setCustomerAuthMode(mode) {
  const forms = {
    login: "customerLoginForm",
    register: "customerRegisterForm",
    forgot: "customerForgotForm",
    reset: "customerResetForm",
  };
  Object.entries(forms).forEach(([key, id]) => {
    document.getElementById(id).classList.toggle("hidden", key !== mode);
  });
  document.querySelectorAll(".customer-auth-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.authMode === mode);
  });
  const descriptions = {
    login: "Sign in to shop fresh, manage your delivery details, and follow your orders.",
    register: "Create your account with delivery details so your first basket can find you.",
    forgot: "Request a one-time reset code for your account.",
    reset: "Use your one-time code to get back into your account.",
  };
  document.getElementById("customerAuthTitle").innerHTML = mode === "login"
    ? `Welcome <em>back.</em>`
    : mode === "register" ? `A fresher <em>start.</em>`
      : mode === "forgot" ? `Reset your <em>password.</em>`
        : `Choose a <em>new password.</em>`;
  document.getElementById("customerAuthDescription").textContent = descriptions[mode];
  if (mode === "reset") {
    document.querySelector('#customerResetForm input[name="email"]').value =
      document.querySelector('#customerForgotForm input[name="email"]').value;
  }
}

function toast(message) {
  const region = document.getElementById("toastRegion");
  const item = document.createElement("div");
  item.className = "toast";
  item.textContent = message;
  region.append(item);
  window.setTimeout(() => item.remove(), 3400);
}

function openModal(content, wide = false) {
  const wrap = document.getElementById("modalWrap");
  const card = document.getElementById("modalCard");
  card.className = `modal-card${wide ? " wide" : ""}`;
  card.innerHTML = content;
  wrap.classList.remove("hidden");
  document.body.classList.add("locked");
  const firstInput = card.querySelector("input:not([type=hidden]), select, textarea");
  if (firstInput) window.setTimeout(() => firstInput.focus(), 50);
}

function closeModal() {
  document.getElementById("modalWrap").classList.add("hidden");
  if (!document.getElementById("cartDrawer").classList.contains("open")) document.body.classList.remove("locked");
}

function cartQuantity() {
  return Object.values(state.cart).reduce((sum, quantity) => sum + Number(quantity), 0);
}

function cartSubtotal() {
  return Object.entries(state.cart).reduce((sum, [id, quantity]) => {
    const product = state.products.find((item) => item.id === id);
    return sum + (product ? product.price * quantity : 0);
  }, 0);
}

function deliveryCost(subtotal) {
  if (!subtotal || subtotal >= FREE_DELIVERY_THRESHOLD) return 0;
  return DELIVERY_FEE;
}

function renderCategories() {
  document.getElementById("categoryRow").innerHTML = CATEGORIES.map((category) => `
    <button class="category-chip ${activeCategory === category.name ? "active" : ""}" data-category="${escapeHtml(category.name)}">
      <span class="category-emoji">${category.emoji}</span>${escapeHtml(category.name)}
    </button>
  `).join("");
}

function renderProducts() {
  let products = state.products.filter((product) => {
    const inCategory = activeCategory === "All good things" || product.category === activeCategory;
    const query = searchTerm.toLowerCase();
    const matches = !query || `${product.name} ${product.category} ${product.badge}`.toLowerCase().includes(query);
    return inCategory && matches;
  });
  const sort = document.getElementById("sortSelect").value;
  if (sort === "price-low") products.sort((a, b) => a.price - b.price);
  if (sort === "price-high") products.sort((a, b) => b.price - a.price);
  if (sort === "name") products.sort((a, b) => a.name.localeCompare(b.name));
  document.getElementById("resultsLabel").textContent = searchTerm
    ? `${products.length} fresh find${products.length === 1 ? "" : "s"}`
    : activeCategory === "All good things" ? "Fresh from the market" : `Fresh ${activeCategory.toLowerCase()}`;
  document.getElementById("emptyProducts").classList.toggle("hidden", products.length > 0);
  const scoreNote = document.getElementById("productScoreNote");
  scoreNote.classList.toggle("hidden", !products.some((product) => Number.isInteger(product.qualityScore)));
  document.getElementById("productGrid").innerHTML = products.map((product, index) => `
    <article class="product-card">
      <div class="product-image">
        ${product.badge ? `<span class="product-badge">${escapeHtml(product.badge)}</span>` : ""}
        <button class="product-like ${state.favorites.includes(product.id) ? "liked" : ""}" data-favorite="${escapeHtml(product.id)}" aria-label="${state.favorites.includes(product.id) ? "Remove from" : "Add to"} favourites">${state.favorites.includes(product.id) ? "♥" : "♡"}</button>
        <span class="product-emoji" aria-hidden="true">${escapeHtml(product.emoji || "🛍️")}</span>
        ${product.imageUrl ? `<img class="product-photo" src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}" loading="${index < 8 ? "eager" : "lazy"}" referrerpolicy="no-referrer" />` : ""}
      </div>
      <div class="product-info">
        <div class="product-category">${escapeHtml(product.category)}</div>
        <div class="product-name-row"><h3 class="product-name">${escapeHtml(product.name)}</h3></div>
        <div class="product-weight">${escapeHtml(product.unit)}</div>
        ${Number.isInteger(product.qualityScore) ? `<div class="product-quality-score" aria-label="Photo quality score ${product.qualityScore} out of 100">Photo score <strong>${product.qualityScore}/100</strong></div>` : ""}
        <div class="product-bottom"><span class="product-price">${money(product.price)} <small>/ ${escapeHtml(product.unit.split(" ").at(-1) || "item")}</small></span><button class="add-button" data-add="${escapeHtml(product.id)}" aria-label="Add ${escapeHtml(product.name)} to bag">+</button></div>
      </div>
    </article>
  `).join("");
}

document.addEventListener("error", (event) => {
  if (!(event.target instanceof HTMLImageElement)) return;
  event.target.classList.add("image-unavailable");
  event.target.closest(".product-image, .admin-product-image")?.classList.add("image-unavailable");
}, true);

function renderCart() {
  const count = cartQuantity();
  const subtotal = cartSubtotal();
  const delivery = deliveryCost(subtotal);
  document.getElementById("cartCount").textContent = count;
  document.getElementById("drawerCartCount").textContent = count;
  document.getElementById("drawerCartItemLabel").textContent = count === 1 ? "item" : "items";
  document.getElementById("cartSubtotal").textContent = money(subtotal);
  document.getElementById("cartDelivery").textContent = delivery ? money(delivery) : "Free";
  document.getElementById("cartTotal").textContent = money(subtotal + delivery);
  document.getElementById("deliveryHint").textContent = !subtotal
    ? `Free delivery on orders over ${money(FREE_DELIVERY_THRESHOLD)}.`
    : subtotal >= FREE_DELIVERY_THRESHOLD ? "Lovely — you've unlocked free delivery!"
      : `You're ${money(FREE_DELIVERY_THRESHOLD - subtotal)} away from free delivery.`;
  document.getElementById("freeDeliveryCaption").textContent = subtotal >= FREE_DELIVERY_THRESHOLD
    ? "Free delivery unlocked"
    : `Free delivery at ${money(FREE_DELIVERY_THRESHOLD)}`;
  const progress = Math.min(100, subtotal / FREE_DELIVERY_THRESHOLD * 100);
  const progressBar = document.querySelector(".cart-progress-track");
  document.getElementById("freeDeliveryProgress").style.width = `${progress}%`;
  progressBar.setAttribute("aria-valuenow", progress.toFixed(0));
  document.getElementById("cartDeliveryProgress").classList.toggle("unlocked", subtotal >= FREE_DELIVERY_THRESHOLD);
  const entries = Object.entries(state.cart).filter(([id, quantity]) => quantity > 0 && state.products.some((product) => product.id === id));
  const isEmpty = entries.length === 0;
  document.getElementById("cartItems").innerHTML = entries.map(([id, quantity]) => {
    const product = state.products.find((item) => item.id === id);
    return `<article class="cart-item">
      <div class="cart-item-image">${product.imageUrl ? `<img src="${escapeHtml(product.imageUrl)}" alt="" loading="lazy" />` : escapeHtml(product.emoji || "🛍️")}</div>
      <div class="cart-item-main"><div class="cart-item-category">${escapeHtml(product.category)}</div><h3 class="cart-item-name">${escapeHtml(product.name)}</h3><div class="cart-item-weight">${escapeHtml(product.unit)} · ${money(product.price)} each</div>
      <div class="quantity-control" aria-label="Quantity"><button data-quantity="${escapeHtml(id)}" data-change="-1" aria-label="Remove one ${escapeHtml(product.name)}">−</button><span>${quantity}</span><button data-quantity="${escapeHtml(id)}" data-change="1" aria-label="Add one ${escapeHtml(product.name)}">+</button></div></div>
      <div class="cart-item-side"><button class="cart-remove" data-remove="${escapeHtml(id)}" aria-label="Remove ${escapeHtml(product.name)} from basket">×</button><strong class="cart-item-price">${money(product.price * quantity)}</strong></div>
    </article>`;
  }).join("");
  document.getElementById("cartEmpty").classList.toggle("hidden", !isEmpty);
  document.getElementById("cartSummary").classList.toggle("hidden", isEmpty);
}

function renderHeader() {
  const address = state.addresses.find((item) => item.id === state.selectedAddressId);
  document.getElementById("headerLocation").textContent = address ? address.label || address.city : "Choose location";
  document.getElementById("accountButton").title = state.user ? `Account: ${state.user.name}` : "Sign in";
}

function renderOrders(containerId = "customerOrders") {
  const target = document.getElementById(containerId);
  const orders = [...state.orders].sort((a, b) => b.createdAt - a.createdAt);
  if (!orders.length) {
    target.innerHTML = `<div class="no-orders"><span class="success-icon">🧺</span><h3>Nothing in the delivery queue just yet.</h3><p>Your next good thing is only a click away.</p><button class="text-button" data-view="shop">Explore the market <span>↗</span></button></div>`;
    return;
  }
  target.innerHTML = orders.map((order) => {
    const items = (order.items || []).map((item) => `<span>${item.quantity} × ${escapeHtml(item.name)}</span>`).join("");
    const status = order.status || "Placed";
    const progressStatuses = ["Placed", "Preparing", "Out for delivery", "Delivered"];
    const statusHistory = Array.isArray(order.statusHistory) ? order.statusHistory : [];
    const lastActiveStatus = status === "Cancelled"
      ? [...statusHistory].reverse().find((entry) => entry.status !== "Cancelled")?.status || "Placed"
      : status;
    const activeStep = progressStatuses.indexOf(lastActiveStatus);
    const currentStep = activeStep < 0 ? 0 : activeStep;
    const historyByStatus = new Map(statusHistory.map((entry) => [entry.status, entry]));
    const tracking = status === "Cancelled"
      ? `<div class="order-cancelled-note"><strong>Order cancelled</strong>${order.cancelledAt ? `<span>${new Date(order.cancelledAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>` : ""}</div>`
      : "";
    const progress = progressStatuses.map((step, index) => {
      const event = historyByStatus.get(step);
      const timestamp = step === "Placed" ? Number(event?.at) || Number(order.createdAt) : Number(event?.at);
      const dateLabel = Number.isFinite(timestamp) && timestamp > 0
        ? `<small>${new Date(timestamp).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</small>`
        : "";
      const stepState = status === "Cancelled"
        ? index < currentStep ? "complete" : index === currentStep ? "cancelled" : ""
        : index < currentStep ? "complete" : index === currentStep ? "current" : "";
      return `<div class="tracking-step ${stepState}" ${index === currentStep && status !== "Cancelled" ? 'aria-current="step"' : ""}><span class="tracking-dot"></span><strong>${escapeHtml(step)}</strong>${dateLabel}</div>`;
    }).join("");
    const canReturn = status === "Delivered" && order.returnStatus !== "Requested" && order.returnStatus !== "Refunded";
    const canCancel = ["Placed", "Preparing"].includes(status);
    const cancellationRefund = ["Customer cancellation", "Store cancellation"].includes(order.returnReason);
    const returnInfo = order.returnStatus === "Requested"
      ? `<span class="order-status return-requested">${cancellationRefund ? "Refund review requested" : "Return requested"}</span>`
      : order.returnStatus === "Refunded" ? `<span class="order-status">Refunded</span>` : "";
    return `<article class="order-card">
      <div class="order-top"><div><div class="order-id">${escapeHtml(order.id)}</div><div class="order-date">${new Date(order.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</div></div>
      <div class="order-actions"><span class="order-status ${status === "Delivered" ? "" : ""}">${escapeHtml(status)}</span>${returnInfo}</div></div>
      <div class="order-lines">${items || "<span>Order items unavailable</span>"}</div>
      <section class="order-tracking" aria-label="Order progress"><div class="tracking-steps">${progress}</div>${tracking}<p>Tracking updates when the store changes the order status. Live map location is not available.</p></section>
      <div class="order-bottom"><div><span class="order-total">${money(order.total)}</span><span class="order-address"> · ${escapeHtml(order.address?.label || order.address?.city || "Delivery address saved")}</span></div>
      <div class="order-actions">${canCancel ? `<button class="small-action danger" data-cancel-order="${escapeHtml(order.id)}">Cancel order</button>` : ""}${canReturn ? `<button class="small-action" data-return="${escapeHtml(order.id)}">Request return & refund</button>` : ""}</div></div>
    </article>`;
  }).join("");
}

function setView(name) {
  const views = { shop: "shopView", orders: "ordersView" };
  Object.entries(views).forEach(([view, id]) => document.getElementById(id).classList.toggle("hidden", view !== name));
  document.querySelectorAll(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.view === name));
  if (name === "orders") refreshCustomerOrders().catch((error) => toast(error.message));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openDrawer() {
  document.getElementById("scrim").classList.remove("hidden");
  document.getElementById("cartDrawer").classList.add("open");
  document.getElementById("cartDrawer").setAttribute("aria-hidden", "false");
  document.body.classList.add("locked");
}

function closeDrawer() {
  document.getElementById("scrim").classList.add("hidden");
  document.getElementById("cartDrawer").classList.remove("open");
  document.getElementById("cartDrawer").setAttribute("aria-hidden", "true");
  if (document.getElementById("modalWrap").classList.contains("hidden")) document.body.classList.remove("locked");
}

function updateQuantity(id, change) {
  const next = (Number(state.cart[id]) || 0) + change;
  if (next <= 0) delete state.cart[id];
  else state.cart[id] = next;
  persist();
  renderCart();
  renderProducts();
}

function requireCustomer() {
  if (state.user) return true;
  openLoginModal("Please sign in to keep your delivery details and orders together.");
  return false;
}

function openLoginModal(message = "") {
  openModal(`<div class="modal-heading"><div><div class="eyebrow">WELCOME TO THE GOOD SIDE</div><h2 id="modalTitle">${state.user ? "Your account" : "A little hello first."}</h2><p>${state.user ? "Your profile and saved delivery places." : "Sign in to save your details, addresses, and orders."}</p></div><button class="close-button" data-modal-close aria-label="Close">×</button></div>
    ${message ? `<div class="profile-welcome">${escapeHtml(message)}</div>` : ""}
    ${state.user ? `<div class="profile-welcome"><strong>${escapeHtml(state.user.name)}</strong>${escapeHtml(state.user.email)}${state.user.phone ? `<br>${escapeHtml(state.user.phone)}` : ""}</div><div class="form-actions" style="justify-content:space-between"><button class="secondary-button" data-profile-edit>Edit profile</button><button class="secondary-button" data-sign-out>Sign out</button></div><button class="primary-button full-button" data-location-open>Manage delivery addresses <span>→</span></button>` : `<form id="loginForm"><div class="form-grid"><label class="form-field full"><span>Your name</span><input name="name" autocomplete="name" placeholder="e.g. Alex Green" required /></label><label class="form-field full"><span>Email address</span><input name="email" type="email" autocomplete="email" placeholder="you@example.com" required /></label><label class="form-field full"><span>Phone number <small>(optional)</small></span><input name="phone" type="tel" autocomplete="tel" placeholder="Your contact number" /></label></div><button class="primary-button full-button" type="submit">Continue to the good stuff <span>→</span></button><p class="modal-footnote">Demo sign-in only. This prototype does not verify identities or create a secure account.</p></form>`}`);
}

function openProfileEdit() {
  openModal(`<div class="modal-heading"><div><div class="eyebrow">YOUR DETAILS, YOUR WAY</div><h2 id="modalTitle">Edit your profile.</h2><p>Keep the details on your deliveries up to date.</p></div><button class="close-button" data-modal-close aria-label="Close">×</button></div>
    <form id="profileForm"><div class="form-grid"><label class="form-field full"><span>Full name</span><input name="name" value="${escapeHtml(state.user.name)}" required /></label><label class="form-field full"><span>Email address</span><input name="email" type="email" value="${escapeHtml(state.user.email)}" required /></label><label class="form-field full"><span>Phone number</span><input name="phone" type="tel" value="${escapeHtml(state.user.phone || "")}" /></label></div><div class="form-actions"><button type="button" class="secondary-button" data-modal-close>Cancel</button><button class="primary-button">Save changes</button></div></form>`);
}

function openLocations() {
  if (!requireCustomer()) return;
  const addresses = state.addresses;
  openModal(`<div class="modal-heading"><div><div class="eyebrow">AT YOUR DOOR, YOUR WAY</div><h2 id="modalTitle">Delivery addresses.</h2><p>Choose a saved place or add a new one.</p></div><button class="close-button" data-modal-close aria-label="Close">×</button></div>
    <div class="location-actions"><button class="secondary-button" data-detect-location>⌖ &nbsp; Detect my location</button><button class="secondary-button" data-add-address>＋ &nbsp; Add an address</button></div>
    <div class="saved-addresses">    ${addresses.length ? addresses.map((address) => `<div class="address-card ${address.id === state.selectedAddressId ? "selected" : ""}"><div class="address-row"><label><input type="radio" name="selectedAddress" value="${escapeHtml(address.id)}" ${address.id === state.selectedAddressId ? "checked" : ""}><span><strong>${escapeHtml(address.label || "My place")}${address.recipientName ? ` · ${escapeHtml(address.recipientName)}` : ""}</strong><small>${escapeHtml([address.line1, address.line2, address.landmark, address.city, address.state, address.postalCode].filter(Boolean).join(", "))}${address.phone ? `<br>${escapeHtml(address.phone)}` : ""}</small></span></label><div class="address-actions"><button type="button" class="small-action" data-edit-address="${escapeHtml(address.id)}">Edit</button><button type="button" class="small-action danger" data-delete-address="${escapeHtml(address.id)}">Remove</button></div></div></div>`).join("") : `<div class="admin-empty">No saved addresses yet. Add one or detect your location.</div>`}</div>
    ${addresses.length ? `<button class="primary-button full-button" data-save-address-selection>Use this delivery address <span>→</span></button>` : ""}<p class="modal-footnote">Location detection asks your browser for permission. Your saved addresses stay in this browser only.</p>`);
}

function openAddressForm({ detected = false, coords = null, address = null } = {}) {
  const isEdit = Boolean(address);
  openModal(`<div class="modal-heading"><div><div class="eyebrow">ONE MORE LITTLE DETAIL</div><h2 id="modalTitle">${isEdit ? "Edit this address." : detected ? "Confirm your location." : "Add an address."}</h2><p>${detected ? "We found your coordinates; add delivery details so your groceries can find you." : isEdit ? "Update where we should bring the good stuff." : "Where should we bring the good stuff?"}</p></div><button class="close-button" data-modal-close aria-label="Close">×</button></div>
    ${coords ? `<div class="profile-welcome">Location found · ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}. Add the street address for delivery.</div>` : ""}
    <form id="addressForm" data-address-id="${escapeHtml(address?.id || "")}"><div class="form-grid"><label class="form-field"><span>Save as</span><select name="label">${["Home", "Work", "Other"].map((label) => `<option ${address?.label === label ? "selected" : ""}>${label}</option>`).join("")}</select></label><label class="form-field"><span>Recipient name</span><input name="recipientName" autocomplete="name" value="${escapeHtml(address?.recipientName || state.user?.name || "")}" required maxlength="100" /></label><label class="form-field"><span>Contact phone</span><input name="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="+91 98765 43210" value="${escapeHtml(address?.phone || state.user?.phone || "")}" required minlength="10" maxlength="40" /></label><label class="form-field full"><span>House / flat, building and street</span><input name="line1" autocomplete="address-line1" placeholder="Flat or house number, building, street" value="${escapeHtml(address?.line1 || "")}" required maxlength="150" /></label><label class="form-field"><span>Apartment, floor, etc. <small>(optional)</small></span><input name="line2" autocomplete="address-line2" placeholder="Apartment, unit, floor" value="${escapeHtml(address?.line2 || "")}" maxlength="100" /></label><label class="form-field"><span>Landmark <small>(optional)</small></span><input name="landmark" placeholder="Nearby landmark" value="${escapeHtml(address?.landmark || "")}" maxlength="100" /></label><label class="form-field"><span>City / town</span><input name="city" autocomplete="address-level2" placeholder="City" value="${escapeHtml(address?.city || "")}" required maxlength="100" /></label><label class="form-field"><span>State</span><input name="state" autocomplete="address-level1" placeholder="State" value="${escapeHtml(address?.state || "")}" required maxlength="100" /></label><label class="form-field"><span>PIN code</span><input name="postalCode" autocomplete="postal-code" inputmode="numeric" pattern="[0-9]{6}" placeholder="6-digit PIN code" value="${escapeHtml(address?.postalCode || "")}" required /></label><label class="form-field full"><span>Delivery instructions <small>(optional)</small></span><input name="note" placeholder="Gate code, leave at door, preferred time..." value="${escapeHtml(address?.note || "")}" maxlength="300" /></label></div><div class="form-actions"><button type="button" class="secondary-button" data-location-open>Back</button><button class="primary-button">${isEdit ? "Save changes" : "Save address"}</button></div></form>`);
}

function openCheckout() {
  if (!cartQuantity()) return;
  if (!requireCustomer()) return;
  checkoutAddressId = state.selectedAddressId;
  if (!state.addresses.length) {
    openModal(`<div class="modal-heading"><div><div class="eyebrow">ALMOST AT YOUR DOOR</div><h2 id="modalTitle">Where should we deliver?</h2><p>Add a delivery address before choosing a payment method.</p></div><button class="close-button" data-modal-close aria-label="Close">×</button></div><button class="primary-button full-button" data-add-address>＋ Add a delivery address</button>`);
    return;
  }
  if (!state.addresses.some((item) => item.id === checkoutAddressId)) checkoutAddressId = state.addresses[0].id;
  renderCheckout();
}

function renderCheckout(errorMessage = "") {
  const subtotal = cartSubtotal();
  const total = subtotal + deliveryCost(subtotal);
  openModal(`<div class="modal-heading"><div><div class="eyebrow">A FEW MORE GOOD CHOICES</div><h2 id="modalTitle">Checkout.</h2><p>Confirm where to deliver and how you'd like to pay.</p></div><button class="close-button" data-modal-close aria-label="Close">×</button></div>
    <form id="checkoutForm">
      <div class="form-field full"><span>Delivering to</span><div class="choice-list">${state.addresses.map((address) => `<label class="choice-card"><input type="radio" name="addressId" value="${escapeHtml(address.id)}" ${address.id === checkoutAddressId ? "checked" : ""}><span><strong>${escapeHtml(address.label || "My place")}${address.recipientName ? ` · ${escapeHtml(address.recipientName)}` : ""}</strong><small>${escapeHtml([address.line1, address.line2, address.landmark, address.city, address.state, address.postalCode].filter(Boolean).join(", "))}${address.phone ? `<br>${escapeHtml(address.phone)}` : ""}${address.note ? `<br>Note: ${escapeHtml(address.note)}` : ""}</small></span></label>`).join("")}</div><button type="button" class="text-button" data-add-address style="margin-top:9px">＋ Add a different address</button></div>
      <div class="form-field full payment-method-field" style="margin-top:17px"><span>Payment method</span><div class="payment-choice-list"><label class="payment-choice-card"><input type="radio" name="payment" value="razorpay" checked><span class="payment-choice-symbol">₹</span><span class="payment-choice-copy"><strong>Razorpay</strong><small>UPI · cards · wallets</small></span></label><label class="payment-choice-card"><input type="radio" name="payment" value="cash"><span class="payment-choice-symbol">COD</span><span class="payment-choice-copy"><strong>Pay on delivery</strong><small>Pay when it arrives</small></span></label></div></div>
      <div class="checkout-total"><span>Order total (delivery included)</span><strong>${money(total)}</strong></div>
      ${errorMessage ? `<div class="inline-error">${escapeHtml(errorMessage)}</div>` : ""}
      <button class="primary-button full-button" type="submit">Continue to payment · ${money(total)} <span>→</span></button>
      <p class="modal-footnote">Razorpay requires store keys and is verified by the server. Pay on delivery is also available.</p>
    </form>`, true);
}

function openReturnModal(orderId) {
  const order = state.orders.find((item) => item.id === orderId);
  if (!order) return;
  openModal(`<div class="modal-heading"><div><div class="eyebrow">WE'RE HERE TO MAKE IT RIGHT</div><h2 id="modalTitle">Return & refund.</h2><p>Tell us what went wrong with order ${escapeHtml(order.id)}.</p></div><button class="close-button" data-modal-close aria-label="Close">×</button></div>
    <form id="returnForm" data-order-id="${escapeHtml(order.id)}"><label class="form-field"><span>Reason for return</span><select name="reason" required><option value="">Choose a reason</option><option>Item arrived damaged</option><option>Wrong item delivered</option><option>Quality wasn't right</option><option>Something else</option></select></label><label class="form-field" style="margin-top:13px"><span>Tell us a little more <small>(optional)</small></span><textarea name="details" placeholder="A few details help us sort this out."></textarea></label><div class="profile-welcome" style="margin:15px 0 0">Request a refund of <strong>${money(order.total)}</strong> to your original payment method. Refund is subject to store review; no payment is processed in this demo.</div><div class="form-actions"><button type="button" class="secondary-button" data-modal-close>Not now</button><button class="primary-button">Submit return request <span>→</span></button></div></form>`);
}

async function placeOrder(form) {
  const data = new FormData(form);
  const address = state.addresses.find((item) => item.id === data.get("addressId"));
  if (!address) {
    renderCheckout("Choose or add a delivery address to continue.");
    return;
  }
  if (!cartQuantity()) {
    closeModal();
    toast("Your bag is empty — add a fresh find first.");
    return;
  }
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const requestBody = {
        items: Object.entries(state.cart).map(([id, quantity]) => ({ id, quantity })),
        address,
      };
    if (data.get("payment") === "razorpay") {
      await startRazorpayPayment(requestBody);
      return;
    }
    const { order } = await apiRequest("/api/orders", {
      method: "POST",
      body: JSON.stringify({ ...requestBody, payment: "cash" }),
    });
    finishOrder(order);
  } catch (error) {
    renderCheckout(error.message);
  }
}

function finishOrder(order) {
  state.orders = [order, ...state.orders.filter((item) => item.id !== order.id)];
  state.cart = {};
  state.selectedAddressId = order.address?.id || state.selectedAddressId;
  persist();
  renderCart();
  renderHeader();
  const paymentNote = order.payment === "razorpay"
    ? "Payment was confirmed by Razorpay."
    : "Pay your delivery partner when your order arrives.";
  openModal(`<div class="success-panel"><div class="success-icon">✓</div><h2 id="modalTitle">That's a good choice.</h2><p>Order ${escapeHtml(order.id)} is confirmed. Total: ${money(order.total)}. ${paymentNote} Your order status is “Placed.”</p><button class="primary-button full-button" data-modal-close>Lovely, thanks <span>→</span></button></div>`);
}

let razorpaySdkPromise;
function loadRazorpaySdk() {
  if (window.Razorpay) return Promise.resolve();
  if (razorpaySdkPromise) return razorpaySdkPromise;
  razorpaySdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => {
      razorpaySdkPromise = null;
      reject(new Error("Razorpay checkout could not load. Check your internet connection and try again."));
    };
    document.head.append(script);
  });
  return razorpaySdkPromise;
}

async function startRazorpayPayment(requestBody) {
  const { payment } = await apiRequest("/api/payments/razorpay/orders", {
    method: "POST",
    body: JSON.stringify(requestBody),
  });
  await loadRazorpaySdk();
  const checkout = new window.Razorpay({
    key: payment.keyId,
    amount: payment.amount,
    currency: payment.currency,
    name: "Green Basket",
    description: "Grocery order payment",
    order_id: payment.orderId,
    prefill: payment.prefill,
    theme: { color: "#315b3c" },
    handler: async (result) => {
      try {
        const verified = await apiRequest("/api/payments/razorpay/verify", {
          method: "POST",
          body: JSON.stringify(result),
        });
        finishOrder(verified.order);
      } catch (error) {
        renderCheckout(error.message);
      }
    },
    modal: {
      ondismiss: () => {
        if (document.getElementById("checkoutForm")) {
          document.querySelector('#checkoutForm button[type="submit"]').disabled = false;
        }
      },
    },
  });
  checkout.on("payment.failed", (result) => {
    const message = result.error?.description || "Razorpay could not complete the payment. Please try again.";
    renderCheckout(message);
  });
  checkout.open();
}

function init() {
  if (stateNeedsMigration) persist();
  setCustomerAuthMode("login");
  renderHeader();
  renderCategories();
  renderProducts();
  renderCart();
  renderOrders();

  document.addEventListener("click", async (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.hasAttribute("data-view")) { setView(target.dataset.view); return; }
    if (target.hasAttribute("data-auth-mode")) {
      setCustomerAuthMode(target.dataset.authMode);
      if (target.dataset.authMode === "forgot") {
        document.querySelector('#customerForgotForm input[name="email"]').value =
          document.querySelector('#customerLoginForm input[name="email"]').value;
      }
      return;
    }
    if (target.hasAttribute("data-home")) { setView("shop"); return; }
    if (target.hasAttribute("data-category")) {
      activeCategory = target.dataset.category;
      renderCategories();
      renderProducts();
      return;
    }
    if (target.hasAttribute("data-add")) {
      updateQuantity(target.dataset.add, 1);
      toast("Added to your bag — a little more goodness!");
      return;
    }
    if (target.hasAttribute("data-quantity")) { updateQuantity(target.dataset.quantity, Number(target.dataset.change)); return; }
    if (target.hasAttribute("data-remove")) {
      updateQuantity(target.dataset.remove, -Number(state.cart[target.dataset.remove] || 0));
      toast("Item removed from your basket.");
      return;
    }
    if (target.hasAttribute("data-favorite")) {
      const id = target.dataset.favorite;
      state.favorites = state.favorites.includes(id) ? state.favorites.filter((item) => item !== id) : [...state.favorites, id];
      persist();
      renderProducts();
      return;
    }
    if (target.id === "cartButton") { openDrawer(); return; }
    if (target.id === "accountButton") { openLoginModal(); return; }
    if (target.id === "refreshOrdersButton") {
      target.disabled = true;
      try {
        await refreshCustomerOrders();
        toast("Order status refreshed.");
      } catch (error) {
        toast(error.message);
      } finally {
        if (target.isConnected) target.disabled = false;
      }
      return;
    }
    if (target.id === "locationButton" || target.hasAttribute("data-location-open")) { openLocations(); return; }
    if (target.hasAttribute("data-close")) { closeDrawer(); return; }
    if (target.hasAttribute("data-modal-close")) { closeModal(); return; }
    if (target.id === "checkoutButton") { openCheckout(); return; }
    if (target.id === "shopNowButton") { document.getElementById("catalog").scrollIntoView({ behavior: "smooth" }); return; }
    if (target.hasAttribute("data-add-address")) { openAddressForm(); return; }
    if (target.hasAttribute("data-edit-address")) {
      const address = state.addresses.find((item) => item.id === target.dataset.editAddress);
      if (address) openAddressForm({ address });
      return;
    }
    if (target.hasAttribute("data-delete-address")) {
      const address = state.addresses.find((item) => item.id === target.dataset.deleteAddress);
      if (!address || !window.confirm(`Remove the ${address.label || "saved"} address?`)) return;
      state.addresses = state.addresses.filter((item) => item.id !== address.id);
      if (state.selectedAddressId === address.id) state.selectedAddressId = state.addresses[0]?.id || "";
      persist(); renderHeader(); openLocations(); toast("Saved address removed.");
      return;
    }
    if (target.hasAttribute("data-detect-location")) {
      if (!navigator.geolocation) { toast("Location detection is not supported by this browser. You can add an address instead."); return; }
      target.disabled = true;
      target.textContent = "Finding your location…";
      navigator.geolocation.getCurrentPosition(
        (position) => openAddressForm({ detected: true, coords: position.coords }),
        (error) => {
          const messages = { 1: "Location permission was denied. Allow location access in your browser or add an address manually.", 2: "Your location could not be determined. Try again or add an address manually.", 3: "Location request timed out. Try again or add an address manually." };
          openLocations();
          toast(messages[error.code] || "Couldn't detect your location. Add an address manually.");
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
      );
      return;
    }
    if (target.hasAttribute("data-save-address-selection")) {
      const selected = document.querySelector('input[name="selectedAddress"]:checked');
      if (!selected) { toast("Choose an address first."); return; }
      state.selectedAddressId = selected.value;
      persist(); renderHeader(); closeModal(); toast("Delivery address updated.");
      return;
    }
    if (target.hasAttribute("data-return")) { openReturnModal(target.dataset.return); return; }
    if (target.hasAttribute("data-cancel-order")) {
      const order = state.orders.find((item) => item.id === target.dataset.cancelOrder);
      if (!order || !["Placed", "Preparing"].includes(order.status || "Placed")) {
        toast("This order can no longer be cancelled because it is out for delivery.");
        return;
      }
      if (!window.confirm(`Cancel order ${order.id}? It can no longer be cancelled once it is out for delivery.`)) return;
      target.disabled = true;
      try {
        const result = await apiRequest(`/api/orders/${encodeURIComponent(order.id)}/cancel`, { method: "POST" });
        state.orders = state.orders.map((item) => item.id === order.id ? result.order : item);
        persist();
        renderOrders();
        toast(result.order.returnStatus === "Requested"
          ? "Order cancelled. Your refund request is waiting for store review."
          : "Order cancelled.");
      } catch (error) {
        toast(error.message);
        if (target.isConnected) target.disabled = false;
      }
      return;
    }
    if (target.hasAttribute("data-profile-edit")) { openProfileEdit(); return; }
    if (target.hasAttribute("data-sign-out")) {
      apiRequest("/api/customer/logout", { method: "POST" })
        .catch((error) => console.error("Could not end the customer session:", error))
        .finally(() => {
          state.user = null;
          state.orders = [];
          persist();
          setCustomerSignedIn(null);
          closeModal();
          toast("You've been signed out.");
        });
      return;
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target.id === "searchInput") {
      searchTerm = event.target.value.trim();
      renderProducts();
    }
  });
  document.getElementById("sortSelect").addEventListener("change", renderProducts);
  document.getElementById("scrim").addEventListener("click", closeDrawer);
  document.getElementById("modalWrap").addEventListener("click", (event) => {
    if (event.target.id === "modalWrap") closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { closeModal(); closeDrawer(); }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      setView("shop");
      document.getElementById("searchInput").focus();
    }
  });

  document.addEventListener("change", (event) => {
    if (event.target.name === "addressId") checkoutAddressId = event.target.value;
  });

  document.addEventListener("submit", async (event) => {
    const form = event.target;
    event.preventDefault();
    if (form.id === "customerLoginForm") {
      const data = new FormData(form);
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      document.getElementById("customerLoginError").classList.add("hidden");
      document.getElementById("customerLoginError").classList.remove("success");
      try {
        await startCustomerSession("/api/portal/login", {
          email: String(data.get("email")).trim(),
          password: String(data.get("password")),
          rememberMe: data.get("rememberMe") === "on",
        });
      } catch (error) {
        const errorElement = document.getElementById("customerLoginError");
        errorElement.textContent = error.message;
        errorElement.classList.remove("hidden");
      } finally {
        button.disabled = false;
      }
      return;
    }
    if (form.id === "customerRegisterForm") {
      const data = new FormData(form);
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      const errorElement = document.getElementById("customerRegisterError");
      errorElement.classList.add("hidden");
      try {
        await startCustomerSession("/api/customer/register", {
          name: String(data.get("name")).trim(),
          email: String(data.get("email")).trim(),
          password: String(data.get("password")),
          rememberMe: data.get("rememberMe") === "on",
          phone: String(data.get("phone")).trim(),
          address: {
            recipientName: String(data.get("name")).trim(),
            phone: String(data.get("phone")).trim(),
            line1: String(data.get("line1")).trim(),
            line2: String(data.get("line2") || "").trim(),
            city: String(data.get("city")).trim(),
            state: String(data.get("state") || "").trim(),
            postalCode: String(data.get("postalCode")).trim(),
          },
        });
      } catch (error) {
        errorElement.textContent = error.message;
        errorElement.classList.remove("hidden");
      } finally {
        button.disabled = false;
      }
      return;
    }
    if (form.id === "loginForm") {
      const data = new FormData(form);
      await startCustomerSession("/api/customer/login", {
        email: String(data.get("email")).trim(),
        password: String(data.get("password")),
      }).catch((error) => toast(error.message));
      return;
    }
    if (form.id === "customerForgotForm") {
      const data = new FormData(form);
      const email = String(data.get("email")).trim();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      const errorElement = document.getElementById("customerForgotError");
      errorElement.classList.add("hidden");
      try {
        await apiRequest("/api/customer/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        setCustomerAuthMode("reset");
        const resetError = document.getElementById("customerResetError");
        resetError.textContent = "If that account exists, a reset code was created. Email delivery isn't configured in this local demo; check the server terminal.";
        resetError.classList.add("success");
        resetError.classList.remove("hidden");
      } catch (error) {
        errorElement.textContent = error.message;
        errorElement.classList.remove("hidden");
      } finally {
        button.disabled = false;
      }
      return;
    }
    if (form.id === "customerResetForm") {
      const data = new FormData(form);
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      const errorElement = document.getElementById("customerResetError");
      errorElement.classList.remove("success");
      try {
        await apiRequest("/api/customer/reset-password", {
          method: "POST",
          body: JSON.stringify({
            email: String(data.get("email")).trim(),
            code: String(data.get("code")).trim(),
            password: String(data.get("password")),
          }),
        });
        setCustomerAuthMode("login");
        form.reset();
        const loginError = document.getElementById("customerLoginError");
        loginError.textContent = "Password updated. Sign in with your new password.";
        loginError.classList.add("success");
        loginError.classList.remove("hidden");
      } catch (error) {
        errorElement.textContent = error.message;
        errorElement.classList.remove("hidden");
      } finally {
        button.disabled = false;
      }
      return;
    }
    if (form.id === "profileForm") {
      const data = new FormData(form);
      try {
        const result = await apiRequest("/api/customer/session", {
          method: "PATCH",
          body: JSON.stringify({ name: String(data.get("name")).trim(), email: String(data.get("email")).trim(), phone: String(data.get("phone") || "").trim() }),
        });
        state.user = result.user;
        persist(); renderHeader(); closeModal(); toast("Your profile is looking good.");
      } catch (error) {
        toast(error.message);
      }
      return;
    }
    if (form.id === "addressForm") {
      const data = new FormData(form);
      const address = { id: form.dataset.addressId || makeId("addr"), label: String(data.get("label")), recipientName: String(data.get("recipientName")).trim(), phone: String(data.get("phone")).trim(), city: String(data.get("city")).trim(), state: String(data.get("state")).trim(), line1: String(data.get("line1")).trim(), line2: String(data.get("line2") || "").trim(), landmark: String(data.get("landmark") || "").trim(), postalCode: String(data.get("postalCode")).trim(), note: String(data.get("note") || "").trim() };
      const existingAddress = state.addresses.findIndex((item) => item.id === address.id);
      if (existingAddress >= 0) state.addresses[existingAddress] = address;
      else state.addresses.push(address);
      state.selectedAddressId = address.id;
      checkoutAddressId = address.id;
      persist(); renderHeader();
      if (cartQuantity()) renderCheckout();
      else { openLocations(); toast(existingAddress >= 0 ? "Address updated." : "Address saved. Choose it whenever you're ready."); }
      return;
    }
    if (form.id === "checkoutForm") { placeOrder(form); return; }
    if (form.id === "returnForm") {
      const order = state.orders.find((item) => item.id === form.dataset.orderId);
      if (!order || order.status !== "Delivered") {
        closeModal(); toast("Returns are available for delivered orders. Please check the order status."); return;
      }
      const data = new FormData(form);
      try {
        const result = await apiRequest(`/api/orders/${encodeURIComponent(order.id)}/return`, {
          method: "POST",
          body: JSON.stringify({ reason: String(data.get("reason")), details: String(data.get("details") || "").trim() }),
        });
        state.orders = state.orders.map((item) => item.id === order.id ? result.order : item);
        persist(); closeModal(); renderOrders();
        toast("Return request sent. Your store will review the refund.");
      } catch (error) {
        toast(error.message);
      }
      return;
    }
  });

  document.getElementById("newsletterForm").addEventListener("submit", (event) => {
    event.preventDefault();
    event.currentTarget.reset();
    toast("You're on the list — watch your inbox for a little goodness.");
  });
}

init();

async function initializeCustomerApp() {
  try {
    const [productResponse, sessionResponse] = await Promise.all([
      apiRequest("/api/products"),
      apiRequest("/api/customer/session"),
    ]);
    state.products = productResponse.products;
    state.currency = productResponse.currency;
    setCustomerSignedIn(sessionResponse.user);
    if (sessionResponse.user) {
      const orderResponse = await apiRequest("/api/orders");
      state.orders = orderResponse.orders;
    }
    persist();
    renderCategories();
    renderProducts();
    renderCart();
    renderOrders();
  } catch (error) {
    console.error("Could not initialize the customer store:", error);
    toast(`The store server is unavailable: ${error.message}`);
  }
}

initializeCustomerApp();
