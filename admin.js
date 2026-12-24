const adminApp = document.getElementById("adminApp");
const modalWrap = document.getElementById("adminModalWrap");
const modalCard = document.getElementById("adminModalCard");
const toastRegion = document.getElementById("adminToastRegion");
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });
const productCategories = ["Fruit & veg", "Bakery", "Dairy & eggs", "Pantry", "Drinks"];
let selectedTab = "products";
let products = [];
let orders = [];
let ordersSearch = "";
let ordersStatusFilter = "all";
let ordersRange = "all";
let cameraStream = null;
let cameraRequestId = 0;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const money = (amount) => currency.format(Number(amount) || 0);

function toast(message) {
  const item = document.createElement("div");
  item.className = "admin-toast";
  item.textContent = message;
  toastRegion.append(item);
  window.setTimeout(() => item.remove(), 3500);
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) window.location.replace("/");
    throw new Error(data.error || `Request failed (${response.status}).`);
  }
  return data;
}

function showApp() {
  adminApp.classList.remove("hidden");
  loadPortal().catch((error) => toast(error.message));
}

function openModal(markup) {
  modalCard.innerHTML = markup;
  modalWrap.classList.remove("hidden");
  document.body.classList.add("locked");
  const input = modalCard.querySelector("input, select");
  if (input) input.focus();
}

function closeModal() {
  stopProductCamera();
  modalWrap.classList.add("hidden");
  document.body.classList.remove("locked");
}

function stopProductCamera() {
  cameraRequestId += 1;
  cameraStream?.getTracks().forEach((track) => track.stop());
  cameraStream = null;
  const video = document.getElementById("productCamera");
  if (video) {
    video.pause();
    video.srcObject = null;
    video.classList.add("hidden");
  }
  const captureButton = document.getElementById("captureProductPhoto");
  if (captureButton) captureButton.disabled = true;
}

async function startProductCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera access is not available in this browser. Use localhost or a secure HTTPS connection.");
  }
  stopProductCamera();
  const requestId = cameraRequestId;
  const video = document.getElementById("productCamera");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment" } });
  if (requestId !== cameraRequestId || !document.getElementById("productForm")) {
    stream.getTracks().forEach((track) => track.stop());
    return;
  }
  cameraStream = stream;
  try {
    video.srcObject = cameraStream;
    video.classList.remove("hidden");
    await video.play();
    document.getElementById("captureProductPhoto").disabled = false;
  } catch (error) {
    stopProductCamera();
    throw error;
  }
}

function scoreProductPhoto(imageData) {
  const { data, width, height } = imageData;
  let brightnessTotal = 0;
  let brightnessSquaredTotal = 0;
  const gray = new Float32Array(width * height);
  for (let pixel = 0, index = 0; index < data.length; index += 4, pixel += 1) {
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const light = 0.299 * red + 0.587 * green + 0.114 * blue;
    brightnessTotal += light;
    brightnessSquaredTotal += light * light;
    gray[pixel] = light;
  }
  const pixelCount = width * height;
  const brightness = brightnessTotal / pixelCount;
  const contrast = Math.sqrt(Math.max(0, brightnessSquaredTotal / pixelCount - brightness ** 2));
  let edgeVariance = 0;
  let edgeCount = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const edge = gray[index - width] + gray[index - 1] + gray[index + 1] + gray[index + width] - 4 * gray[index];
      edgeVariance += edge * edge;
      edgeCount += 1;
    }
  }
  const sharpness = edgeCount ? edgeVariance / edgeCount : 0;
  const lightScore = Math.max(0, 100 - Math.abs(brightness - 135) * 1.15);
  const contrastScore = Math.min(100, contrast * 2.5);
  const focusScore = Math.min(100, sharpness / 2.5);
  const score = Math.round(lightScore * 0.35 + contrastScore * 0.25 + focusScore * 0.4);
  const tips = [];
  if (brightness < 75) tips.push("Add more light.");
  else if (brightness > 205) tips.push("Reduce glare or harsh light.");
  if (contrast < 24) tips.push("Use a clearer background contrast.");
  if (focusScore < 45) tips.push("Hold the camera steady and tap to focus.");
  if (!tips.length) tips.push("Lighting and focus look good.");
  return { score, tips };
}

function createProductPhoto(video) {
  const canvas = document.createElement("canvas");
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!sourceWidth || !sourceHeight) throw new Error("The camera is not ready yet. Please try again.");
  for (const size of [512, 448, 384, 320, 256]) {
    const scale = Math.min(1, size / Math.max(sourceWidth, sourceHeight));
    canvas.width = Math.round(sourceWidth * scale);
    canvas.height = Math.round(sourceHeight * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.78, 0.68, 0.58, 0.48]) {
      const photo = canvas.toDataURL("image/jpeg", quality);
      if (photo.length <= 96000) return { photo, analysis: scoreProductPhoto(canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height)) };
    }
  }
  throw new Error("Could not compress this photo enough to save. Try a simpler background or use a smaller camera image.");
}

async function loadPortal() {
  const [productResponse, orderResponse] = await Promise.all([
    request("/api/admin/products"),
    request("/api/admin/orders"),
  ]);
  products = productResponse.products;
  orders = orderResponse.orders;
  renderPortal();
}

function renderProducts() {
  document.getElementById("adminProductCount").textContent = products.length;
  const target = document.getElementById("adminProductsPanel");
  if (!products.length) {
    target.innerHTML = `<div class="admin-empty">Your shelves are empty. Add a product to get started.</div>`;
    return;
  }
  target.innerHTML = `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>PRICE (INR)</th><th>IN STOCK</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>
    ${products.map((product, index) => `<tr><td><div class="admin-item"><span class="admin-product-image">${product.imageUrl ? `<img src="${escapeHtml(product.imageUrl)}" alt="" loading="${index < 8 ? "eager" : "lazy"}" referrerpolicy="no-referrer" />` : `<span>${escapeHtml(product.emoji || "🛍️")}</span>`}</span><span><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.unit)}</small>${Number.isInteger(product.qualityScore) ? `<small class="photo-score">Photo score: ${product.qualityScore}/100</small>` : ""}</span></div></td><td>${escapeHtml(product.category)}</td><td>${money(product.price)}</td><td>${Number(product.stock) || 0}</td><td><span class="stock-status ${(Number(product.stock) || 0) < 10 ? "low" : ""}">${(Number(product.stock) || 0) < 10 ? "Low stock" : "In stock"}</span></td><td><div class="table-actions"><button class="small-action" data-edit-product="${escapeHtml(product.id)}">Edit</button><button class="small-action danger" data-delete-product="${escapeHtml(product.id)}">Delete</button></div></td></tr>`).join("")}
    </tbody></table></div>`;
}

function orderIsInRange(order, range) {
  const createdAt = Number(order.createdAt) || 0;
  const now = new Date();
  if (range === "today") {
    return createdAt >= new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }
  if (range === "30d") return createdAt >= Date.now() - 30 * 24 * 60 * 60 * 1000;
  return true;
}

function csvCell(value) {
  let text = String(value ?? "");
  const phoneNumber = /^\+[\d\s().-]+$/.test(text);
  if (/^[\s]*[=+\-@]/.test(text) && !phoneNumber) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadOrdersCsv(filteredOrders) {
  if (!filteredOrders.length) {
    toast("There are no matching orders to export.");
    return;
  }
  const columns = [
    ["Order ID", (order) => order.id],
    ["Date", (order) => new Date(order.createdAt).toISOString()],
    ["Customer name", (order) => order.customerName],
    ["Customer email", (order) => order.customerEmail],
    ["Customer phone", (order) => order.customerPhone],
    ["Items", (order) => (order.items || []).map((item) => `${item.quantity} x ${item.name} @ INR ${Number(item.price || 0).toFixed(2)}`).join("; ")],
    ["Subtotal INR", (order) => order.subtotal],
    ["Delivery INR", (order) => order.delivery],
    ["Total INR", (order) => order.total],
    ["Payment method", (order) => order.payment],
    ["Payment status", (order) => order.payment === "razorpay" ? order.paymentStatus || "Paid" : order.paymentStatus || "Pending"],
    ["Payment reference", (order) => order.paymentId],
    ["Order status", (order) => order.status],
    ["Return status", (order) => order.returnStatus],
    ["Return reason", (order) => order.returnReason],
    ["Return details", (order) => order.returnDetails],
    ["Return requested at", (order) => order.returnRequestedAt ? new Date(order.returnRequestedAt).toISOString() : ""],
    ["Refund approved at", (order) => order.refundApprovedAt ? new Date(order.refundApprovedAt).toISOString() : ""],
    ["Cash collected at", (order) => order.cashCollectedAt ? new Date(order.cashCollectedAt).toISOString() : ""],
    ["Delivery label", (order) => order.address?.label],
    ["Recipient", (order) => order.address?.recipientName],
    ["Delivery phone", (order) => order.address?.phone],
    ["Address", (order) => [order.address?.line1, order.address?.line2, order.address?.landmark, order.address?.city, order.address?.state, order.address?.postalCode].filter(Boolean).join(", ")],
    ["Delivery instructions", (order) => order.address?.note],
  ];
  const csv = [
    columns.map(([heading]) => csvCell(heading)).join(","),
    ...filteredOrders.map((order) => columns.map(([, getValue]) => csvCell(getValue(order))).join(",")),
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `green-basket-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderOrders() {
  document.getElementById("adminOrderCount").textContent = orders.length;
  const target = document.getElementById("adminOrdersPanel");
  const reportingOrders = orders.filter((order) => orderIsInRange(order, ordersRange));
  const activeOrders = reportingOrders.filter((order) => order.status !== "Cancelled");
  const refundedOrders = reportingOrders.filter((order) => order.returnStatus === "Refunded");
  const netSales = activeOrders.filter((order) => order.returnStatus !== "Refunded")
    .reduce((sum, order) => sum + (Number(order.total) || 0), 0);
  const collected = reportingOrders.filter((order) => (
    (order.payment === "razorpay" && order.paymentStatus === "Paid")
    || (order.payment === "cash" && order.paymentStatus === "Collected")
  )).reduce((sum, order) => sum + (Number(order.total) || 0), 0);
  const pendingCash = activeOrders.filter((order) => order.payment === "cash"
    && order.paymentStatus !== "Collected" && order.returnStatus !== "Refunded")
    .reduce((sum, order) => sum + (Number(order.total) || 0), 0);
  const refunded = refundedOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0);
  const search = ordersSearch.trim().toLowerCase();
  const filteredOrders = reportingOrders.filter((order) => {
    const matchesStatus = ordersStatusFilter === "all" || order.status === ordersStatusFilter;
    const searchable = [
      order.id, order.customerName, order.customerEmail, order.customerPhone,
      ...(order.items || []).map((item) => item.name),
    ].join(" ").toLowerCase();
    return matchesStatus && (!search || searchable.includes(search));
  }).sort((a, b) => b.createdAt - a.createdAt);
  target.innerHTML = `<section class="billing-dashboard">
    <div class="billing-heading"><div><div class="eyebrow">YOUR STORE AT A GLANCE</div><h2>Orders & billing</h2><p>Track sales, collections, refunds, and every customer order from one place.</p></div><button class="primary-button export-orders-button" type="button" data-export-orders>↓ &nbsp; Export all orders CSV</button></div>
    <div class="billing-range"><span>Summary period</span><select data-orders-range aria-label="Billing summary period"><option value="all" ${ordersRange === "all" ? "selected" : ""}>All time</option><option value="30d" ${ordersRange === "30d" ? "selected" : ""}>Last 30 days</option><option value="today" ${ordersRange === "today" ? "selected" : ""}>Today</option></select><small>${reportingOrders.length} order${reportingOrders.length === 1 ? "" : "s"} in this period</small></div>
    <div class="billing-metrics">
      <article class="billing-metric sales"><span>NET SALES</span><strong>${money(netSales)}</strong><small>Excludes cancelled and refunded orders</small></article>
      <article class="billing-metric collected"><span>MONEY RECEIVED</span><strong>${money(collected)}</strong><small>Captured online + cash marked collected</small></article>
      <article class="billing-metric pending"><span>CASH TO COLLECT</span><strong>${money(pendingCash)}</strong><small>Active pay-on-delivery orders not collected</small></article>
      <article class="billing-metric refunded"><span>REFUNDS TO PROCESS</span><strong>${money(refunded)}</strong><small>${refundedOrders.length} approved · payouts aren't issued in this demo</small></article>
    </div>
    <div class="billing-orders-heading"><div><h3>Order book</h3><p>Search and filter the list. CSV export always includes every order.</p></div></div>
    <div class="billing-filters"><label class="billing-search"><span>⌕</span><input type="search" data-orders-search value="${escapeHtml(ordersSearch)}" placeholder="Search customer, product, or order ID" aria-label="Search orders" /></label><label class="billing-status-filter"><span>Status</span><select data-orders-status-filter aria-label="Filter by order status"><option value="all" ${ordersStatusFilter === "all" ? "selected" : ""}>All statuses</option>${["Placed", "Preparing", "Out for delivery", "Delivered", "Cancelled"].map((status) => `<option value="${status}" ${ordersStatusFilter === status ? "selected" : ""}>${status}</option>`).join("")}</select></label></div>
    <div class="billing-orders">${filteredOrders.length ? filteredOrders.map((order) => {
    const items = (order.items || []).map((item) => `<span>${item.quantity} × ${escapeHtml(item.name)}</span>`).join("");
    const cancellationRefund = ["Customer cancellation", "Store cancellation"].includes(order.returnReason);
    const returnBadge = order.returnStatus === "Requested"
      ? `<span class="order-status return-requested">${cancellationRefund ? "Cancellation refund review" : "Return requested"}</span>`
      : order.returnStatus === "Refunded" ? `<span class="order-status">Refunded</span>` : "";
    const statusClass = `status-${String(order.status || "Placed").toLowerCase().replace(/[^a-z]+/g, "-")}`;
    const currentStatus = order.status || "Placed";
    const nextStatuses = {
      Placed: ["Preparing", "Cancelled"],
      Preparing: ["Out for delivery", "Cancelled"],
      "Out for delivery": ["Delivered"],
      Delivered: [],
      Cancelled: [],
    }[currentStatus] || [];
    const paymentLabel = order.payment === "razorpay"
      ? `Razorpay · ${order.paymentStatus || "Paid"}`
      : order.payment === "cash" ? `Pay on delivery · ${order.paymentStatus || "Pending"}` : `${order.payment || "Payment"} · Demo`;
    const address = order.address || {};
    const deliveryAddress = [
      address.recipientName,
      [address.line1, address.line2, address.landmark, address.city, address.state, address.postalCode].filter(Boolean).join(", "),
      address.phone ? `Contact ${address.phone}` : "",
      address.note ? `Note: ${address.note}` : "",
    ].filter(Boolean).join(" · ");
    return `<article class="order-card">
      <div class="order-top"><div><div class="order-id">${escapeHtml(order.id)}</div><div class="order-date">Placed ${new Date(order.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</div></div><div class="order-actions"><span class="order-status ${statusClass}">${escapeHtml(order.status || "Placed")}</span>${returnBadge}</div></div>
      <div class="order-customer"><span class="order-label">ORDERED BY</span><strong>${escapeHtml(order.customerName || "Customer")}</strong><span>${escapeHtml(order.customerEmail || "Email unavailable")}</span>${order.customerPhone ? `<span>${escapeHtml(order.customerPhone)}</span>` : ""}</div>
      <div class="order-lines">${items || "<span>Order items unavailable</span>"}</div>
      <div class="order-bottom"><div><span class="order-total">${money(order.total)}</span><span class="order-address"> · ${escapeHtml(deliveryAddress || "Delivery address unavailable")}</span><div class="order-payment">${escapeHtml(paymentLabel)}${order.paymentId ? ` · Ref ${escapeHtml(order.paymentId)}` : ""}</div></div>
      <div class="order-actions"><label class="order-status-control"><span class="order-label">DELIVERY STATUS</span><select class="status-select" data-order-status="${escapeHtml(order.id)}" aria-label="Update status for ${escapeHtml(order.id)}">${[currentStatus, ...nextStatuses].map((status) => `<option ${status === currentStatus ? "selected" : ""}>${escapeHtml(status)}</option>`).join("")}</select></label>${order.payment === "cash" && order.status !== "Cancelled" && order.returnStatus !== "Refunded" ? `<label class="order-status-control"><span class="order-label">CASH COLLECTION</span><select class="status-select" data-payment-status="${escapeHtml(order.id)}" aria-label="Update cash collection for ${escapeHtml(order.id)}"><option value="Pending" ${order.paymentStatus !== "Collected" ? "selected" : ""}>Pending</option><option value="Collected" ${order.paymentStatus === "Collected" ? "selected" : ""}>Collected</option></select></label>` : ""}${order.returnStatus === "Requested" ? `<button class="small-action" data-refund="${escapeHtml(order.id)}">Approve refund</button>` : ""}</div></div>
    </article>`;
    }).join("") : `<div class="admin-empty">${orders.length ? "No orders match these filters." : "No orders yet. Customer orders will appear here."}</div>`}</div>
  </section>`;
  target.querySelector("[data-export-orders]").addEventListener("click", () => downloadOrdersCsv([...orders].sort((a, b) => b.createdAt - a.createdAt)));
  target.querySelector("[data-orders-range]").addEventListener("change", (event) => {
    ordersRange = event.target.value;
    renderOrders();
  });
  target.querySelector("[data-orders-status-filter]").addEventListener("change", (event) => {
    ordersStatusFilter = event.target.value;
    renderOrders();
  });
  target.querySelector("[data-orders-search]").addEventListener("input", (event) => {
    const input = event.currentTarget;
    const cursor = input.selectionStart;
    ordersSearch = input.value;
    renderOrders();
    const updatedInput = target.querySelector("[data-orders-search]");
    updatedInput.focus();
    updatedInput.setSelectionRange(cursor, cursor);
  });
}

function renderPortal() {
  renderProducts();
  renderOrders();
  document.getElementById("adminProductsPanel").classList.toggle("hidden", selectedTab !== "products");
  document.getElementById("adminOrdersPanel").classList.toggle("hidden", selectedTab !== "orders");
  document.querySelectorAll(".admin-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.adminTab === selectedTab));
}

function openProductForm(product = null) {
  const editing = Boolean(product);
  openModal(`<div class="admin-modal-heading"><div><div class="eyebrow">KEEP THE SHELVES HAPPY</div><h2 id="adminModalTitle">${editing ? "Edit this good thing." : "Add a product."}</h2><p>Changes are shared with the customer storefront.</p></div><button class="close-button" data-modal-close aria-label="Close">×</button></div>
    <form id="productForm" data-product-id="${escapeHtml(product?.id || "")}"><div class="admin-form-grid">
      <label class="admin-form-field full"><span>Product name</span><input name="name" value="${escapeHtml(product?.name || "")}" required maxlength="120" /></label>
      <label class="admin-form-field"><span>Category</span><select name="category" required>${productCategories.map((category) => `<option ${product?.category === category ? "selected" : ""}>${category}</option>`).join("")}</select></label>
      <label class="admin-form-field"><span>Price (INR)</span><input name="price" type="number" step="0.01" min="0.01" value="${product ? Number(product.price).toFixed(2) : ""}" required /></label>
      <label class="admin-form-field"><span>Unit / size</span><input name="unit" value="${escapeHtml(product?.unit || "")}" required maxlength="50" /></label>
      <label class="admin-form-field"><span>Stock quantity</span><input name="stock" type="number" min="0" step="1" value="${product ? Number(product.stock) || 0 : "10"}" required /></label>
      <label class="admin-form-field"><span>Emoji fallback</span><input name="emoji" value="${escapeHtml(product?.emoji || "🥬")}" maxlength="8" /></label>
      <label class="admin-form-field"><span>Badge (optional)</span><input name="badge" value="${escapeHtml(product?.badge || "")}" maxlength="32" /></label>
      <label class="admin-form-field full"><span>Product image</span><input name="imageUrl" type="text" value="${escapeHtml(product?.imageUrl || "")}" placeholder="https://example.com/product-photo.jpg" /><small>Paste an HTTPS image link or take a product photo below. Captured images stay on this local store.</small></label>
      <div class="admin-image-preview ${product?.imageUrl ? "" : "hidden"}" id="adminImagePreview">${product?.imageUrl ? `<img src="${escapeHtml(product.imageUrl)}" alt="Product image preview" />` : ""}<span>Product photo preview</span></div>
      <div class="product-photo-tools full">
        <div class="photo-tool-actions"><button type="button" class="secondary-button" data-start-product-camera>Open camera</button><button type="button" class="primary-button" id="captureProductPhoto" data-capture-product-photo disabled>Take photo &amp; score</button></div>
        <video id="productCamera" class="product-camera hidden" autoplay playsinline aria-label="Live product camera preview"></video>
        <input type="hidden" name="qualityScore" value="${Number.isInteger(product?.qualityScore) ? product.qualityScore : ""}" />
        <div id="productPhotoAnalysis" class="photo-analysis ${Number.isInteger(product?.qualityScore) ? "" : "hidden"}" aria-live="polite">
          ${Number.isInteger(product?.qualityScore) ? `<span class="photo-assistant-title">Product photo assistant</span><strong>Photo quality score: ${product.qualityScore}/100</strong><span>Saved with this product. Retake the photo to refresh its score.</span>` : ""}
        </div>
        <small class="photo-disclaimer">This local visual estimate checks photo lighting, contrast, and focus. It does not assess freshness, ripeness, or food safety.</small>
      </div>
    </div><div class="admin-form-actions"><button type="button" class="secondary-button" data-modal-close>Cancel</button><button class="primary-button">${editing ? "Save changes" : "Add to the shelves"}</button></div></form>`);
}

async function saveProduct(form) {
  const data = new FormData(form);
  const body = Object.fromEntries(data.entries());
  body.price = Number(body.price);
  body.stock = Number(body.stock);
  body.qualityScore = body.qualityScore === "" ? null : Number(body.qualityScore);
  const productId = form.dataset.productId;
  const result = await request(productId ? `/api/admin/products/${encodeURIComponent(productId)}` : "/api/admin/products", {
    method: productId ? "PUT" : "POST",
    body: JSON.stringify(body),
  });
  if (productId) {
    products = products.map((product) => product.id === productId ? result.product : product);
  } else {
    products.unshift(result.product);
  }
  closeModal();
  renderProducts();
  toast(productId ? "Product details updated." : "A new good thing is on the shelves.");
}

async function updateOrder(orderId, changes, successMessage) {
  const result = await request(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
  orders = orders.map((order) => order.id === orderId ? result.order : order);
  renderOrders();
  toast(successMessage);
}

document.getElementById("adminSignOut").addEventListener("click", async () => {
  try {
    await request("/api/admin/logout", { method: "POST" });
    window.location.replace("/");
  } catch (error) {
    toast(error.message);
  }
});

document.getElementById("addProductButton").addEventListener("click", () => openProductForm());

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.adminTab) {
    selectedTab = button.dataset.adminTab;
    renderPortal();
    return;
  }
  if (button.hasAttribute("data-modal-close")) {
    closeModal();
    return;
  }
  try {
    if (button.hasAttribute("data-start-product-camera")) {
      await startProductCamera();
    } else if (button.hasAttribute("data-capture-product-photo")) {
      const video = document.getElementById("productCamera");
      const { photo, analysis } = createProductPhoto(video);
      const imageInput = document.querySelector('#productForm [name="imageUrl"]');
      const scoreInput = document.querySelector('#productForm [name="qualityScore"]');
      imageInput.value = photo;
      scoreInput.value = analysis.score;
      const preview = document.getElementById("adminImagePreview");
      preview.classList.remove("hidden", "image-unavailable");
      preview.innerHTML = `<img src="${photo}" alt="Captured product photo preview" /><span>Captured product photo</span>`;
      const result = document.getElementById("productPhotoAnalysis");
      result.classList.remove("hidden");
      result.innerHTML = `<span class="photo-assistant-title">Product photo assistant</span><strong>Photo quality score: ${analysis.score}/100</strong><span>${escapeHtml(analysis.tips.join(" "))} This is a photo-quality estimate only.</span>`;
      stopProductCamera();
    } else if (button.dataset.editProduct) {
      const product = products.find((item) => item.id === button.dataset.editProduct);
      if (product) openProductForm(product);
    } else if (button.dataset.deleteProduct) {
      const product = products.find((item) => item.id === button.dataset.deleteProduct);
      if (!product || !window.confirm(`Remove "${product.name}" from the storefront?`)) return;
      await request(`/api/admin/products/${encodeURIComponent(product.id)}`, { method: "DELETE" });
      products = products.filter((item) => item.id !== product.id);
      renderProducts();
      toast("Product removed from the shelves.");
    } else if (button.dataset.refund) {
      await updateOrder(button.dataset.refund, { returnStatus: "Refunded" }, "Demo refund approved. No payout was processed.");
    }
  } catch (error) {
    toast(error.message);
  }
});

document.addEventListener("change", async (event) => {
  const statusSelect = event.target.closest("[data-order-status]");
  const paymentSelect = event.target.closest("[data-payment-status]");
  if (!statusSelect && !paymentSelect) return;
  try {
    if (statusSelect) {
      await updateOrder(statusSelect.dataset.orderStatus, { status: statusSelect.value }, "Order status updated.");
    } else {
      await updateOrder(paymentSelect.dataset.paymentStatus, { paymentStatus: paymentSelect.value }, "Cash collection updated.");
    }
  } catch (error) {
    toast(error.message);
    loadPortal().catch((loadError) => toast(loadError.message));
  }
});

document.addEventListener("input", (event) => {
  if (event.target.name !== "imageUrl") return;
  const scoreInput = document.querySelector('#productForm [name="qualityScore"]');
  if (scoreInput) scoreInput.value = "";
  const analysis = document.getElementById("productPhotoAnalysis");
  if (analysis) {
    analysis.classList.add("hidden");
    analysis.replaceChildren();
  }
  const preview = document.getElementById("adminImagePreview");
  if (!preview) return;
  const url = event.target.value.trim();
  if (!url) {
    preview.classList.add("hidden");
    preview.replaceChildren();
    return;
  }
  if (!url.startsWith("https://")) return;
  preview.classList.remove("hidden");
  preview.innerHTML = `<img src="${escapeHtml(url)}" alt="Product image preview" /><span>Product photo preview</span>`;
});

document.addEventListener("error", (event) => {
  if (!(event.target instanceof HTMLImageElement)) return;
  event.target.closest(".admin-product-image")?.classList.add("image-unavailable");
  if (event.target.closest(".admin-image-preview")) {
    event.target.remove();
    const preview = document.getElementById("adminImagePreview");
    if (preview) preview.classList.add("image-unavailable");
  }
}, true);

document.addEventListener("submit", async (event) => {
  if (event.target.id !== "productForm") return;
  event.preventDefault();
  const button = event.target.querySelector('button[type="submit"], .admin-form-actions .primary-button');
  button.disabled = true;
  try {
    await saveProduct(event.target);
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
});

modalWrap.addEventListener("click", (event) => {
  if (event.target === modalWrap) closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});

request("/api/admin/session")
  .then((session) => session.authenticated ? showApp() : window.location.replace("/"))
  .catch((error) => {
    console.error("Could not check the admin session:", error);
    toast(`Could not check the admin session: ${error.message}`);
  });
