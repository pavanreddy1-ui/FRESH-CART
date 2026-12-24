const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");
require("dotenv").config();
const { MongoClient } = require("mongodb");

const PORT = Number(process.env.PORT || 8000);
const ADMIN_EMAIL = "pavansuthareddy1@gmail.com";
const ADMIN_PASSWORD = "12345";
const CURRENCY = "INR";
const FREE_DELIVERY_THRESHOLD = 999;
const DELIVERY_FEE = 49;
const ORDER_STATUS_TRANSITIONS = {
  Placed: ["Preparing", "Cancelled"],
  Preparing: ["Out for delivery", "Cancelled"],
  "Out for delivery": ["Delivered"],
  Delivered: [],
  Cancelled: [],
};
const SESSION_COOKIE_AGE = 8 * 60 * 60;
const REMEMBERED_SESSION_AGE = 30 * 24 * 60 * 60;
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || "";
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "";
const pendingRazorpayOrders = new Map();
const outdatedSeedImageUrls = new Map([
  ["p3", "https://images.unsplash.com/photo-1585478259715-876acc5be8eb?auto=format&fit=crop&w=800&q=85"],
  ["p21", "https://images.unsplash.com/photo-1553909489-cd47e0ef937f?auto=format&fit=crop&w=800&q=85"],
]);
const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB = process.env.MONGODB_DB || "fresh-cart";
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};
const adminSessions = new Map();
const customerSessions = new Map();
const rememberedCustomerSessions = new Map();
const passwordResetRequests = new Map();
const publicFiles = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/styles.css": ["styles.css", mimeTypes[".css"]],
  "/app.js": ["app.js", mimeTypes[".js"]],
  "/admin": ["admin.html", "text/html; charset=utf-8"],
  "/admin.html": ["admin.html", "text/html; charset=utf-8"],
  "/admin.css": ["admin.css", mimeTypes[".css"]],
  "/admin.js": ["admin.js", mimeTypes[".js"]],
};

function readStore() {
  const seedProducts = JSON.parse(fs.readFileSync(path.join(__dirname, "products.json"), "utf8"));
  return { products: seedProducts, orders: [] };
}

function readUsers() {
  return {};
}

function readRememberedCustomerSessions() {
  return [];
}

let store;
let users;
let mongoClient;
let database;

function mongoPersistenceError(operation, error) {
  console.error(`MongoDB could not ${operation}:`, error);
}

function saveStore() {
  store.pendingRazorpayOrders = [...pendingRazorpayOrders.entries()].map(([orderId, pending]) => ({ orderId, ...pending }));
  if (!database) return;
  database.collection("app").replaceOne({ _id: "store" }, { _id: "store", ...store }, { upsert: true })
    .catch((error) => mongoPersistenceError("save the store", error));
}

function saveUsers() {
  if (!database) return;
  database.collection("app").replaceOne({ _id: "users" }, { _id: "users", accounts: users }, { upsert: true })
    .catch((error) => mongoPersistenceError("save customer accounts", error));
}

function saveRememberedCustomerSessions() {
  if (!database) return;
  const sessions = [...rememberedCustomerSessions.entries()].map(([tokenHash, session]) => ({ tokenHash, ...session }));
  database.collection("app").replaceOne({ _id: "sessions" }, { _id: "sessions", sessions }, { upsert: true })
    .catch((error) => mongoPersistenceError("save remembered sessions", error));
}

function sendJson(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

function setSessionCookie(response, name, token, maxAge = SESSION_COOKIE_AGE) {
  const secure = response.__isHttps;
  response.setHeader("Set-Cookie", `${name}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? "; Secure" : ""}`);
}

function clearSessionCookie(response, name) {
  const secure = response.__isHttps;
  response.setHeader("Set-Cookie", `${name}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? "; Secure" : ""}`);
}

function cookieValue(request, name) {
  const cookie = (request.headers.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : "";
}

function hashSessionToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function adminSession(request) {
  const token = cookieValue(request, "gb_admin");
  const session = adminSessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    if (token) adminSessions.delete(token);
    return null;
  }
  return session;
}

function customerSession(request) {
  const token = cookieValue(request, "gb_customer");
  const tokenHash = hashSessionToken(token);
  const session = customerSessions.get(tokenHash);
  if (!session || session.expiresAt <= Date.now()) {
    if (session) customerSessions.delete(tokenHash);
    if (rememberedCustomerSessions.delete(tokenHash)) saveRememberedCustomerSessions();
    return null;
  }
  return session;
}

function sendFile(response, file, contentType) {
  fs.readFile(path.join(__dirname, file), (error, content) => {
    if (error) {
      console.error(`Could not serve ${file}:`, error);
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Could not load this page.");
      return;
    }
    response.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
    response.end(content);
  });
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 128) {
        reject(new Error("Request body is too large."));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Request must contain valid JSON."));
      }
    });
    request.on("error", reject);
  });
}

function normalizeProduct(body, existing = null) {
  const name = String(body.name || "").trim();
  const category = String(body.category || "");
  const price = Number(body.price);
  const stock = Number(body.stock);
  const unit = String(body.unit || "").trim();
  const imageUrl = String(body.imageUrl || "").trim();
  const isCapturedImage = imageUrl.startsWith("data:image/jpeg;base64,")
    && imageUrl.length <= 96000
    && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(imageUrl);
  const qualityScore = body.qualityScore === undefined ? existing?.qualityScore ?? null : body.qualityScore;
  const allowedCategories = ["Fruit & veg", "Bakery", "Dairy & eggs", "Pantry", "Drinks"];
  if (!name || name.length > 120 || !allowedCategories.includes(category) || !unit || unit.length > 50
    || !Number.isFinite(price) || price <= 0 || !Number.isInteger(stock) || stock < 0
    || (imageUrl && !isCapturedImage && (!imageUrl.startsWith("https://") || imageUrl.length > 1200))
    || (qualityScore !== null && (!Number.isInteger(qualityScore) || qualityScore < 0 || qualityScore > 100))) {
    throw new Error("Provide a product name, valid category, positive INR price, unit, whole non-negative stock count, and a valid HTTPS image URL or captured product photo.");
  }
  return {
    id: existing?.id || crypto.randomUUID(),
    name,
    category,
    price: Math.round(price * 100) / 100,
    unit,
    emoji: String(body.emoji || "🥬").trim().slice(0, 8),
    badge: String(body.badge || "").trim().toUpperCase().slice(0, 32),
    imageUrl,
    stock,
    qualityScore,
  };
}

function publicUser(user) {
  return {
    name: user.name,
    email: user.email,
    phone: user.phone,
    address: user.address,
  };
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validAddress(address) {
  return address
    && String(address.line1 || "").trim().length >= 3
    && String(address.line1 || "").trim().length <= 150
    && String(address.line2 || "").trim().length <= 100
    && String(address.landmark || "").trim().length <= 100
    && String(address.city || "").trim().length >= 2
    && String(address.city || "").trim().length <= 100
    && String(address.state || "").trim().length <= 100
    && String(address.recipientName || "").trim().length <= 100
    && String(address.phone || "").trim().length <= 40
    && String(address.note || "").trim().length <= 300
    && /^[0-9]{6}$/.test(String(address.postalCode || "").trim());
}

function normalizeAddress(address) {
  return {
    id: String(address.id || "").slice(0, 100),
    label: String(address.label || "Home").trim().slice(0, 30),
    recipientName: String(address.recipientName || "").trim(),
    phone: String(address.phone || "").trim(),
    line1: String(address.line1 || "").trim(),
    line2: String(address.line2 || "").trim(),
    landmark: String(address.landmark || "").trim(),
    city: String(address.city || "").trim(),
    state: String(address.state || "").trim(),
    postalCode: String(address.postalCode || "").trim(),
    note: String(address.note || "").trim(),
  };
}

function validateOrderItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 100) {
    throw new Error("Your bag must contain items to place an order.");
  }
  const quantities = new Map();
  for (const item of items) {
    const quantity = Number(item.quantity);
    if (typeof item.id !== "string" || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new Error("An item in your bag has an invalid quantity. Refresh the market and try again.");
    }
    quantities.set(item.id, (quantities.get(item.id) || 0) + quantity);
  }
  const orderItems = [];
  for (const [id, quantity] of quantities) {
    const product = store.products.find((candidate) => candidate.id === id);
    if (!product || quantity > 99 || product.stock < quantity) {
      throw new Error("An item in your bag is unavailable or has insufficient stock. Refresh the market and try again.");
    }
    orderItems.push({ id: product.id, name: product.name, price: product.price, quantity });
  }
  return orderItems;
}

function orderTotal(orderItems) {
  const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const delivery = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
  return { subtotal, delivery, total: subtotal + delivery };
}

function ensureOrderStatusHistory(order) {
  if (Array.isArray(order.statusHistory)) return;
  const currentStatus = order.status || "Placed";
  order.statusHistory = [{ status: "Placed", at: Number(order.createdAt) || null }];
  if (currentStatus !== "Placed") order.statusHistory.push({ status: currentStatus, at: null });
}

function updateOrderStatus(order, nextStatus) {
  const currentStatus = order.status || "Placed";
  if (currentStatus === nextStatus) return true;
  if (!ORDER_STATUS_TRANSITIONS[currentStatus]?.includes(nextStatus)) return false;
  ensureOrderStatusHistory(order);
  const changedAt = Date.now();
  order.statusHistory.push({ status: nextStatus, at: changedAt });
  order.status = nextStatus;
  return true;
}

function cancelOrder(order, cancelledBy) {
  if (!updateOrderStatus(order, "Cancelled")) return false;
  const cancellation = order.statusHistory[order.statusHistory.length - 1];
  order.cancelledAt = cancellation.at;
  order.cancelledBy = cancelledBy;
  const paymentWasCollected = (order.payment === "razorpay" && order.paymentStatus === "Paid")
    || (order.payment === "cash" && order.paymentStatus === "Collected");
  if (paymentWasCollected && !order.returnStatus) {
    order.returnStatus = "Requested";
    order.returnReason = `${cancelledBy === "customer" ? "Customer" : "Store"} cancellation`;
    order.returnDetails = "Cancellation before dispatch; refund requires store review.";
    order.returnRequestedAt = cancellation.at;
  }
  for (const item of order.items || []) {
    const product = store.products.find((candidate) => candidate.id === item.id);
    if (product) product.stock += item.quantity;
  }
  return true;
}

function createOrder(session, orderItems, address, payment, paymentId = "", reservedOrderId = "") {
  const { subtotal, delivery, total } = orderTotal(orderItems);
  const createdAt = Date.now();
  const order = {
    id: `GB-${Date.now().toString().slice(-7)}`,
    createdAt,
    items: orderItems,
    subtotal,
    delivery,
    total,
    address,
    payment,
    ...(payment === "cash" ? { paymentStatus: "Pending" } : {}),
    ...(paymentId ? { paymentId, paymentStatus: "Paid" } : {}),
    status: "Placed",
    statusHistory: [{ status: "Placed", at: createdAt }],
    returnStatus: "",
    customerEmail: session.user.email,
    customerName: session.user.name,
    customerPhone: session.user.phone || "",
  };
  store.orders.push(order);
  if (payment === "razorpay") {
    pendingRazorpayOrders.delete(reservedOrderId);
  } else {
    for (const item of orderItems) {
      const product = store.products.find((candidate) => candidate.id === item.id);
      product.stock -= item.quantity;
    }
  }
  saveStore();
  return order;
}

function cleanupExpiredRazorpayOrders() {
  let changed = false;
  for (const [orderId, pending] of pendingRazorpayOrders) {
    if (pending.expiresAt > Date.now()) continue;
    if (pending.reserved) {
      for (const item of pending.orderItems) {
        const product = store.products.find((candidate) => candidate.id === item.id);
        if (product) product.stock += item.quantity;
      }
    }
    pendingRazorpayOrders.delete(orderId);
    changed = true;
  }
  if (changed) saveStore();
}

function razorpayRequest(method, requestPath, payload) {
  return new Promise((resolve, reject) => {
    const body = payload ? JSON.stringify(payload) : "";
    const request = https.request({
      hostname: "api.razorpay.com",
      path: requestPath,
      method,
      auth: `${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`,
      headers: body ? {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
      } : {},
    }, (response) => {
      let responseBody = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { responseBody += chunk; });
      response.on("end", () => {
        let data;
        try {
          data = responseBody ? JSON.parse(responseBody) : {};
        } catch {
          reject(new Error("Razorpay returned an unreadable response."));
          return;
        }
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(data.error?.description || `Razorpay request failed (${response.statusCode}).`));
          return;
        }
        resolve(data);
      });
    });
    request.setTimeout(15000, () => request.destroy(new Error("Razorpay request timed out.")));
    request.on("error", reject);
    if (body) request.write(body);
    request.end();
  });
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { passwordSalt: salt, passwordHash: hash };
}

function verifyPassword(password, account) {
  const actual = crypto.scryptSync(password, account.passwordSalt, 64);
  const expected = Buffer.from(account.passwordHash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function validPassword(password) {
  return typeof password === "string" && password.length >= 8 && password.length <= 128;
}

function createCustomerSession(response, account, role = "", rememberMe = false) {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);
  const maxAge = rememberMe ? REMEMBERED_SESSION_AGE : SESSION_COOKIE_AGE;
  const user = publicUser(account);
  const session = {
    user,
    expiresAt: Date.now() + maxAge * 1000,
  };
  customerSessions.set(tokenHash, session);
  if (rememberMe) {
    rememberedCustomerSessions.set(tokenHash, { email: user.email, expiresAt: session.expiresAt });
    saveRememberedCustomerSessions();
  }
  setSessionCookie(response, "gb_customer", token, maxAge);
  sendJson(response, 200, { user, ...(role ? { role } : {}) });
}

function findOrder(orderId) {
  return store.orders.find((order) => order.id === orderId);
}

async function handleCustomerApi(request, response, pathname) {
  if (pathname === "/api/portal/login" && request.method === "POST") {
    const body = await readBody(request);
    const email = String(body.email || "").trim().toLowerCase();
    if (email === ADMIN_EMAIL && body.password === ADMIN_PASSWORD) {
      const token = crypto.randomBytes(32).toString("hex");
      adminSessions.set(token, { expiresAt: Date.now() + SESSION_COOKIE_AGE * 1000 });
      setSessionCookie(response, "gb_admin", token);
      sendJson(response, 200, { role: "admin" });
      return true;
    }
    const account = users[email];
    if (!account || typeof body.password !== "string" || !verifyPassword(body.password, account)) {
      sendJson(response, 401, { error: "Email or password is incorrect." });
      return true;
    }
    createCustomerSession(response, account, "customer", body.rememberMe === true);
    return true;
  }
  if (pathname === "/api/products" && request.method === "GET") {
    sendJson(response, 200, { currency: CURRENCY, products: store.products });
    return true;
  }
  if (pathname === "/api/customer/session" && request.method === "GET") {
    const session = customerSession(request);
    sendJson(response, 200, { user: session?.user || null });
    return true;
  }
  if (pathname === "/api/customer/session" && request.method === "PATCH") {
    const token = cookieValue(request, "gb_customer");
    const tokenHash = hashSessionToken(token);
    const session = customerSessions.get(tokenHash);
    if (!session || session.expiresAt <= Date.now()) {
      sendJson(response, 401, { error: "Sign in to update your profile." });
      return true;
    }
    const body = await readBody(request);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    if (!name || name.length > 100 || !validEmail(email)) {
      sendJson(response, 400, { error: "Enter your name and a valid email address." });
      return true;
    }
    const account = users[session.user.email];
    if (!account) {
      sendJson(response, 401, { error: "Your account could not be found. Sign in again." });
      return true;
    }
    if (email !== session.user.email && users[email]) {
      sendJson(response, 409, { error: "That email address already belongs to an account." });
      return true;
    }
    const updatedAccount = { ...account, name, email, phone: String(body.phone || "").trim().slice(0, 40) };
    if (body.address !== undefined) {
      if (!validAddress(body.address)) {
        sendJson(response, 400, { error: "Enter a valid street address, city, and 6-digit PIN code." });
        return true;
      }
      updatedAccount.address = {
        id: account.address?.id || `addr-${crypto.randomUUID()}`,
        ...normalizeAddress(body.address),
      };
    }
    if (email !== session.user.email) {
      delete users[session.user.email];
      for (const order of store.orders) {
        if (order.customerEmail === session.user.email) order.customerEmail = email;
      }
    }
    users[email] = updatedAccount;
    saveUsers();
    if (email !== session.user.email) saveStore();
    session.user = publicUser(updatedAccount);
    customerSessions.set(tokenHash, session);
    const rememberedSession = rememberedCustomerSessions.get(tokenHash);
    if (rememberedSession && rememberedSession.email !== email) {
      rememberedSession.email = email;
      saveRememberedCustomerSessions();
    }
    sendJson(response, 200, { user: session.user });
    return true;
  }
  if (pathname === "/api/customer/register" && request.method === "POST") {
    const body = await readBody(request);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim();
    if (!name || name.length > 100 || !validEmail(email) || !validPassword(body.password)
      || phone.replace(/\D/g, "").length < 10 || phone.length > 40 || !validAddress(body.address)) {
      sendJson(response, 400, { error: "Enter your name, a valid email, a password of at least 8 characters, phone number, and complete Indian delivery address." });
      return true;
    }
    if (users[email]) {
      sendJson(response, 409, { error: "An account with that email already exists. Sign in or reset your password." });
      return true;
    }
    const address = {
      id: `addr-${crypto.randomUUID()}`,
      label: "Home",
      recipientName: name,
      phone,
      line1: String(body.address.line1).trim(),
      line2: String(body.address.line2 || "").trim(),
      landmark: String(body.address.landmark || "").trim(),
      city: String(body.address.city).trim(),
      state: String(body.address.state || "").trim(),
      postalCode: String(body.address.postalCode).trim(),
      note: String(body.address.note || "").trim(),
    };
    const password = hashPassword(body.password);
    const account = { name, email, phone, address, ...password, createdAt: Date.now() };
    users[email] = account;
    saveUsers();
    createCustomerSession(response, account, "", body.rememberMe === true);
    return true;
  }
  if (pathname === "/api/customer/login" && request.method === "POST") {
    const body = await readBody(request);
    const email = String(body.email || "").trim().toLowerCase();
    const account = users[email];
    if (!account || typeof body.password !== "string" || !verifyPassword(body.password, account)) {
      sendJson(response, 401, { error: "Email or password is incorrect." });
      return true;
    }
    createCustomerSession(response, account, "", body.rememberMe === true);
    return true;
  }
  if (pathname === "/api/customer/forgot-password" && request.method === "POST") {
    const body = await readBody(request);
    const email = String(body.email || "").trim().toLowerCase();
    const previousRequest = passwordResetRequests.get(email);
    if (previousRequest && previousRequest.requestedAt > Date.now() - 60_000) {
      sendJson(response, 429, { error: "Please wait a minute before requesting another reset code." });
      return true;
    }
    const account = users[email];
    if (validEmail(email) && account) {
      const code = String(crypto.randomInt(0, 100_000_000)).padStart(8, "0");
      passwordResetRequests.set(email, {
        codeHash: crypto.createHash("sha256").update(code).digest("hex"),
        expiresAt: Date.now() + 15 * 60 * 1000,
        requestedAt: Date.now(),
        attempts: 0,
      });
      console.log(`Demo password reset code: ${code}`);
    } else if (validEmail(email)) {
      passwordResetRequests.set(email, { expiresAt: Date.now() + 15 * 60 * 1000, requestedAt: Date.now(), attempts: 0 });
    }
    sendJson(response, 200, { message: "If an account exists for that email, a reset code has been requested." });
    return true;
  }
  if (pathname === "/api/customer/reset-password" && request.method === "POST") {
    const body = await readBody(request);
    const email = String(body.email || "").trim().toLowerCase();
    const challenge = passwordResetRequests.get(email);
    if (!challenge || challenge.expiresAt <= Date.now() || !challenge.codeHash || challenge.attempts >= 5
      || typeof body.code !== "string" || !validPassword(body.password)) {
      sendJson(response, 400, { error: "Reset code is invalid or expired. Request a new code and use a password of at least 8 characters." });
      return true;
    }
    const providedHash = crypto.createHash("sha256").update(body.code).digest();
    const expectedHash = Buffer.from(challenge.codeHash, "hex");
    if (providedHash.length !== expectedHash.length || !crypto.timingSafeEqual(providedHash, expectedHash)) {
      challenge.attempts += 1;
      sendJson(response, 400, { error: "Reset code is invalid or expired. Request a new code and try again." });
      return true;
    }
    const account = users[email];
    if (!account) {
      sendJson(response, 400, { error: "Reset code is invalid or expired. Request a new code and try again." });
      return true;
    }
    Object.assign(account, hashPassword(body.password));
    saveUsers();
    passwordResetRequests.delete(email);
    let rememberedSessionsChanged = false;
    for (const [tokenHash, session] of customerSessions.entries()) {
      if (session.user.email === email) {
        customerSessions.delete(tokenHash);
        rememberedSessionsChanged = rememberedCustomerSessions.delete(tokenHash) || rememberedSessionsChanged;
      }
    }
    if (rememberedSessionsChanged) saveRememberedCustomerSessions();
    sendJson(response, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/customer/logout" && request.method === "POST") {
    const token = cookieValue(request, "gb_customer");
    const tokenHash = hashSessionToken(token);
    customerSessions.delete(tokenHash);
    if (rememberedCustomerSessions.delete(tokenHash)) saveRememberedCustomerSessions();
    clearSessionCookie(response, "gb_customer");
    sendJson(response, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/payments/razorpay/orders" && request.method === "POST") {
    const session = customerSession(request);
    if (!session) {
      sendJson(response, 401, { error: "Sign in to continue to checkout." });
      return true;
    }
    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      sendJson(response, 503, { error: "Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to the server environment." });
      return true;
    }
    const body = await readBody(request);
    let orderItems;
    try {
      orderItems = validateOrderItems(body.items);
    } catch (error) {
      sendJson(response, 400, { error: error.message });
      return true;
    }
    if (!validAddress(body.address)) {
      sendJson(response, 400, { error: "Enter a complete delivery address with a valid 6-digit PIN code." });
      return true;
    }
    const address = normalizeAddress(body.address);
    const quote = orderTotal(orderItems);
    let paymentOrder;
    try {
      paymentOrder = await razorpayRequest("POST", "/v1/orders", {
        amount: Math.round(quote.total * 100),
        currency: CURRENCY,
        receipt: `gb_${crypto.randomUUID().replace(/-/g, "").slice(0, 32)}`,
      });
    } catch (error) {
      console.error("Could not create Razorpay order:", error);
      sendJson(response, 502, { error: "Razorpay could not start the payment. Please try again." });
      return true;
    }
    if (!paymentOrder.id || paymentOrder.amount !== Math.round(quote.total * 100) || paymentOrder.currency !== CURRENCY) {
      console.error("Razorpay returned an order with an unexpected amount or currency.");
      sendJson(response, 502, { error: "Razorpay returned an invalid payment order. Please try again." });
      return true;
    }
    let reservedItems;
    try {
      reservedItems = validateOrderItems(body.items);
    } catch (error) {
      sendJson(response, 409, { error: "Stock changed while checkout was starting. Refresh your bag and try again." });
      return true;
    }
    for (const item of reservedItems) {
      const product = store.products.find((candidate) => candidate.id === item.id);
      product.stock -= item.quantity;
    }
    pendingRazorpayOrders.set(paymentOrder.id, {
      email: session.user.email,
      orderItems: reservedItems,
      address,
      total: quote.total,
      amount: paymentOrder.amount,
      expiresAt: Date.now() + 15 * 60 * 1000,
      reserved: true,
    });
    saveStore();
    sendJson(response, 201, {
      payment: {
        keyId: RAZORPAY_KEY_ID,
        orderId: paymentOrder.id,
        amount: paymentOrder.amount,
        currency: CURRENCY,
        prefill: {
          name: session.user.name,
          email: session.user.email,
          contact: session.user.phone || address.phone,
        },
      },
    });
    return true;
  }
  if (pathname === "/api/payments/razorpay/verify" && request.method === "POST") {
    const session = customerSession(request);
    if (!session) {
      sendJson(response, 401, { error: "Sign in again to verify your payment." });
      return true;
    }
    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      sendJson(response, 503, { error: "Razorpay is not configured on the server." });
      return true;
    }
    const body = await readBody(request);
    const razorpayOrderId = String(body.razorpay_order_id || "");
    const paymentId = String(body.razorpay_payment_id || "");
    const signature = String(body.razorpay_signature || "");
    const existingOrder = store.orders.find((order) => order.paymentId === paymentId && order.customerEmail === session.user.email);
    if (existingOrder) {
      sendJson(response, 200, { order: existingOrder });
      return true;
    }
    const pending = pendingRazorpayOrders.get(razorpayOrderId);
    if (!pending || pending.email !== session.user.email || pending.expiresAt <= Date.now()) {
      pendingRazorpayOrders.delete(razorpayOrderId);
      sendJson(response, 400, { error: "This payment session has expired. Please start checkout again." });
      return true;
    }
    if (pending.verifying) {
      sendJson(response, 409, { error: "This payment is already being verified. Please wait a moment." });
      return true;
    }
    const expectedSignature = crypto.createHmac("sha256", RAZORPAY_KEY_SECRET)
      .update(`${razorpayOrderId}|${paymentId}`)
      .digest();
    if (!/^[a-f\d]{64}$/i.test(signature)) {
      sendJson(response, 400, { error: "Razorpay payment signature is invalid." });
      return true;
    }
    const suppliedSignature = Buffer.from(signature, "hex");
    if (!crypto.timingSafeEqual(expectedSignature, suppliedSignature)) {
      sendJson(response, 400, { error: "Razorpay payment signature is invalid." });
      return true;
    }
    pending.verifying = true;
    try {
      let payment = await razorpayRequest("GET", `/v1/payments/${encodeURIComponent(paymentId)}`);
      if (payment.order_id !== razorpayOrderId || payment.amount !== pending.amount || payment.currency !== CURRENCY) {
        pending.verifying = false;
        sendJson(response, 400, { error: "The payment details do not match this order." });
        return true;
      }
      if (payment.status === "authorized") {
        payment = await razorpayRequest("POST", `/v1/payments/${encodeURIComponent(paymentId)}/capture`, {
          amount: pending.amount,
          currency: CURRENCY,
        });
      }
      if (payment.status !== "captured") {
        pending.verifying = false;
        sendJson(response, 400, { error: "Razorpay has not confirmed the payment. Please try again or choose pay on delivery." });
        return true;
      }
      const order = createOrder(
        session,
        pending.orderItems,
        pending.address,
        "razorpay",
        paymentId,
        razorpayOrderId,
      );
      pendingRazorpayOrders.delete(razorpayOrderId);
      sendJson(response, 201, { order });
    } catch (error) {
      pending.verifying = false;
      console.error("Could not verify or capture Razorpay payment:", error);
      sendJson(response, 502, { error: "Razorpay could not confirm the payment. Please contact the store before retrying." });
    }
    return true;
  }
  if (pathname === "/api/orders" && (request.method === "GET" || request.method === "POST")) {
    const session = customerSession(request);
    if (!session) {
      sendJson(response, 401, { error: "Sign in to access your orders." });
      return true;
    }
    if (request.method === "GET") {
      sendJson(response, 200, { orders: store.orders.filter((order) => order.customerEmail === session.user.email) });
      return true;
    }
    const body = await readBody(request);
    let orderItems;
    try {
      orderItems = validateOrderItems(body.items);
    } catch (error) {
      sendJson(response, 400, { error: error.message });
      return true;
    }
    if (body.payment !== "cash") {
      sendJson(response, 400, { error: "Choose Razorpay for online payment or pay on delivery." });
      return true;
    }
    if (!validAddress(body.address)) {
      sendJson(response, 400, { error: "Enter a complete delivery address with a valid 6-digit PIN code." });
      return true;
    }
    const order = createOrder(session, orderItems, normalizeAddress(body.address), "cash");
    sendJson(response, 201, { order });
    return true;
  }
  const cancelMatch = pathname.match(/^\/api\/orders\/([^/]+)\/cancel$/);
  if (cancelMatch && request.method === "POST") {
    const session = customerSession(request);
    if (!session) {
      sendJson(response, 401, { error: "Sign in to cancel an order." });
      return true;
    }
    const order = findOrder(decodeURIComponent(cancelMatch[1]));
    if (!order || order.customerEmail !== session.user.email) {
      sendJson(response, 404, { error: "Order not found." });
      return true;
    }
    if (!cancelOrder(order, "customer")) {
      sendJson(response, 400, { error: "Orders can only be cancelled before they go out for delivery." });
      return true;
    }
    saveStore();
    sendJson(response, 200, { order });
    return true;
  }
  const returnMatch = pathname.match(/^\/api\/orders\/([^/]+)\/return$/);
  if (returnMatch && request.method === "POST") {
    const session = customerSession(request);
    if (!session) {
      sendJson(response, 401, { error: "Sign in to request a return." });
      return true;
    }
    const order = findOrder(decodeURIComponent(returnMatch[1]));
    if (!order || order.customerEmail !== session.user.email) {
      sendJson(response, 404, { error: "Order not found." });
      return true;
    }
    if (order.status !== "Delivered" || order.returnStatus) {
      sendJson(response, 400, { error: "Returns can only be requested once for delivered orders." });
      return true;
    }
    const body = await readBody(request);
    const allowedReasons = ["Item arrived damaged", "Wrong item delivered", "Quality wasn't right", "Something else"];
    if (!allowedReasons.includes(body.reason)) {
      sendJson(response, 400, { error: "Choose a return reason." });
      return true;
    }
    order.returnStatus = "Requested";
    order.returnReason = body.reason;
    order.returnDetails = String(body.details || "").trim().slice(0, 1000);
    order.returnRequestedAt = Date.now();
    saveStore();
    sendJson(response, 200, { order });
    return true;
  }
  return false;
}

async function handleAdminApi(request, response, pathname) {
  if (pathname === "/api/admin/session" && request.method === "GET") {
    sendJson(response, 200, { authenticated: Boolean(adminSession(request)) });
    return true;
  }
  if (pathname === "/api/admin/logout" && request.method === "POST") {
    const token = cookieValue(request, "gb_admin");
    adminSessions.delete(token);
    clearSessionCookie(response, "gb_admin");
    sendJson(response, 200, { ok: true });
    return true;
  }
  if (!pathname.startsWith("/api/admin/")) return false;
  if (!adminSession(request)) {
    sendJson(response, 401, { error: "Admin sign-in is required." });
    return true;
  }
  if (pathname === "/api/admin/products" && request.method === "GET") {
    sendJson(response, 200, { products: store.products });
    return true;
  }
  if (pathname === "/api/admin/products" && request.method === "POST") {
    const product = normalizeProduct(await readBody(request));
    store.products.unshift(product);
    saveStore();
    sendJson(response, 201, { product });
    return true;
  }
  const productMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
  if (productMatch) {
    const id = decodeURIComponent(productMatch[1]);
    const index = store.products.findIndex((product) => product.id === id);
    if (index < 0) {
      sendJson(response, 404, { error: "Product not found." });
      return true;
    }
    if (request.method === "PUT") {
      store.products[index] = normalizeProduct(await readBody(request), store.products[index]);
      saveStore();
      sendJson(response, 200, { product: store.products[index] });
      return true;
    }
    if (request.method === "DELETE") {
      store.products.splice(index, 1);
      saveStore();
      sendJson(response, 200, { ok: true });
      return true;
    }
  }
  if (pathname === "/api/admin/orders" && request.method === "GET") {
    sendJson(response, 200, { orders: [...store.orders].sort((a, b) => b.createdAt - a.createdAt) });
    return true;
  }
  const orderMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
  if (orderMatch && request.method === "PATCH") {
    const order = findOrder(decodeURIComponent(orderMatch[1]));
    if (!order) {
      sendJson(response, 404, { error: "Order not found." });
      return true;
    }
    const body = await readBody(request);
    const allowedStatuses = Object.keys(ORDER_STATUS_TRANSITIONS);
    if (body.status && !allowedStatuses.includes(body.status)) {
      sendJson(response, 400, { error: "Choose a valid order status." });
      return true;
    }
    if (body.status && body.status !== (order.status || "Placed")
      && !ORDER_STATUS_TRANSITIONS[order.status || "Placed"]?.includes(body.status)) {
      sendJson(response, 400, { error: "Order status can only move forward; cancellation is only available before dispatch." });
      return true;
    }
    if (Object.hasOwn(body, "paymentStatus")
      && (order.payment !== "cash" || !["Pending", "Collected"].includes(body.paymentStatus)
        || (body.status || order.status) === "Cancelled" || order.returnStatus === "Refunded")) {
      sendJson(response, 400, { error: "Cash collection can only be updated for active pay-on-delivery orders." });
      return true;
    }
    if (body.status) {
      if (body.status === "Cancelled") cancelOrder(order, "admin");
      else updateOrderStatus(order, body.status);
    }
    if (Object.hasOwn(body, "paymentStatus")) {
      order.paymentStatus = body.paymentStatus;
      if (body.paymentStatus === "Collected") order.cashCollectedAt = Date.now();
      else delete order.cashCollectedAt;
    }
    if (body.returnStatus === "Refunded" && order.returnStatus === "Requested") {
      order.returnStatus = "Refunded";
      order.refundApprovedAt = Date.now();
    }
    saveStore();
    sendJson(response, 200, { order });
    return true;
  }
  sendJson(response, 405, { error: "Unsupported admin API operation." });
  return true;
}

function createServer() {
  return http.createServer(async (request, response) => {
    const origin = request.headers.origin;
    const host = request.headers.host;
    const forwardedProto = request.headers["x-forwarded-proto"]?.split(",")[0].trim();
    const forwardedHost = request.headers["x-forwarded-host"]?.split(",")[0].trim();
    const publicHost = forwardedHost || host;
    const proto = forwardedProto || "http";
    const expectedOrigin = publicHost ? `${proto}://${publicHost}` : "";
    response.__isHttps = proto === "https";
    if (origin && origin !== expectedOrigin) {
      response.writeHead(403);
      response.end("Origin not allowed.");
      return;
    }
    if (origin) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Credentials", "true");
      response.setHeader("Vary", "Origin");
    }
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "same-origin");
    if (request.method === "OPTIONS") {
      response.writeHead(204, { "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" });
      response.end();
      return;
    }
    const pathname = new URL(request.url, `http://${host || "localhost"}`).pathname;
    try {
      cleanupExpiredRazorpayOrders();
      if (await handleCustomerApi(request, response, pathname)) return;
      if (await handleAdminApi(request, response, pathname)) return;
      const file = publicFiles[pathname];
      if (!file) {
        response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("Not found");
        return;
      }
      if (pathname === "/admin" || pathname === "/admin.html" || pathname === "/admin.css" || pathname === "/admin.js") {
        if (!adminSession(request)) {
          response.writeHead(302, { Location: "/", "Cache-Control": "no-store" });
          response.end();
          return;
        }
      }
      sendFile(response, file[0], file[1]);
    } catch (error) {
      console.error("Green Basket request failed:", error);
      if (!response.headersSent) sendJson(response, 500, { error: "The server could not complete that request." });
      else response.destroy();
    }
  });
}

async function initializeDatabase() {
  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI is required. Set it to your MongoDB Atlas connection string.");
  }
  mongoClient = new MongoClient(MONGODB_URI);
  await mongoClient.connect();
  database = mongoClient.db(MONGODB_DB);

  const seedProducts = JSON.parse(fs.readFileSync(path.join(__dirname, "products.json"), "utf8"));
  const savedStore = await database.collection("app").findOne({ _id: "store" });
  if (savedStore && Array.isArray(savedStore.products) && Array.isArray(savedStore.orders)) {
    const seedById = new Map(seedProducts.map((product) => [product.id, product]));
    store = {
      ...savedStore,
      products: savedStore.products.map((product) => {
        const seeded = seedById.get(product.id);
        return seeded
          ? {
              ...seeded,
              ...product,
              imageUrl: product.imageUrl === outdatedSeedImageUrls.get(product.id) ? seeded.imageUrl : product.imageUrl || seeded.imageUrl,
            }
          : product;
      }),
    };
  } else {
    store = { products: seedProducts, orders: [] };
  }

  const savedUsers = await database.collection("app").findOne({ _id: "users" });
  users = savedUsers?.accounts && typeof savedUsers.accounts === "object" && !Array.isArray(savedUsers.accounts)
    ? savedUsers.accounts
    : {};

  const savedSessions = await database.collection("app").findOne({ _id: "sessions" });
  for (const savedSession of savedSessions?.sessions || []) {
    const { tokenHash, email, expiresAt } = savedSession;
    if (!/^[a-f\d]{64}$/.test(tokenHash) || typeof email !== "string"
      || !Number.isFinite(expiresAt) || expiresAt <= Date.now() || !users[email]) continue;
    const user = publicUser(users[email]);
    customerSessions.set(tokenHash, { user, expiresAt });
    rememberedCustomerSessions.set(tokenHash, { email, expiresAt });
  }

  for (const pending of store.pendingRazorpayOrders || []) {
    if (pending.orderId) {
      const { orderId, ...details } = pending;
      pendingRazorpayOrders.set(orderId, details);
    }
  }
  cleanupExpiredRazorpayOrders();
  await saveInitialMongoState();
  console.log(`Connected to MongoDB database "${MONGODB_DB}".`);
}

async function saveInitialMongoState() {
  await Promise.all([
    database.collection("app").replaceOne({ _id: "store" }, { _id: "store", ...store }, { upsert: true }),
    database.collection("app").replaceOne({ _id: "users" }, { _id: "users", accounts: users }, { upsert: true }),
  ]);
}

async function start() {
  await initializeDatabase();
  const server = createServer();
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Green Basket available on port ${PORT}`);
  });

  async function shutDown() {
    server.close(async () => {
      await mongoClient?.close();
      process.exit(0);
    });
  }

  process.once("SIGINT", shutDown);
  process.once("SIGTERM", shutDown);
}

let vercelServer;
let initializationPromise;

async function getVercelServer() {
  if (!initializationPromise) initializationPromise = initializeDatabase();
  await initializationPromise;
  if (!vercelServer) vercelServer = createServer();
  return vercelServer;
}

if (process.env.VERCEL) {
  module.exports = async (request, response) => {
    const server = await getVercelServer();
    server.emit("request", request, response);
  };
} else {
  start().catch((error) => {
    console.error("Could not start Green Basket:", error);
    process.exitCode = 1;
  });
}
