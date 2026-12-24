# Green Basket

A responsive grocery-store prototype with one sign-in portal for customers and the store admin, served by a small Node.js server. It uses built-in Node.js modules; no package installation or build step is required.

## Run it

Run `node server.js` from the project folder (or use the **Run Green Basket website** VS Code task). Open the single local site:

- Green Basket sign-in: <http://127.0.0.1:8000>

## Deploy

The Node server listens on `process.env.PORT` and binds to `0.0.0.0`, so it can run on hosted Node platforms.

Set the platform start command to:

```sh
npm start
```

Set `MONGODB_URI` in the platform environment to the MongoDB Atlas SRV connection string.
For local runs, put it in a `.env` file; `.env` is excluded from Git.

Do not deploy this project only as a static site: `/api/...` login and account requests must reach `server.js`. Customer accounts and store data are currently stored in temporary server files and will not persist across a redeploy or across stateless instances unless the platform provides persistent storage.

Sign in with a customer email and password to open the shop. Sign in with the authorized admin email and password to open store management at the same site. The admin page and its scripts are only served after the server verifies an admin session. Product and order data are saved by the local server in a temporary JSON file. Customer profile, addresses, cart, and favourites remain in that browser's local storage.

## Included

- Grocery storefront with categories, search, sorting, favourites, and a shopping cart
- 24 seeded grocery products priced in Indian rupees (INR)
- Customer email/password accounts, editable profile, saved delivery addresses, browser location detection, and optional 30-day remembered sign-in
- Customer password reset codes (the local demo prints reset codes in the server terminal because no email sender is configured)
- Checkout with saved Indian delivery addresses, delivery instructions, Razorpay payments, and pay-on-delivery
- Customer order history with timestamped delivery progress, pre-dispatch cancellation, and post-delivery return/refund requests
- Shared sign-in that routes the authorized admin account (`pavansuthareddy1@gmail.com`) to store management and customer accounts to the shop
- Server-verified admin session with an HTTP-only cookie and sign-out
- Admin product add/edit/remove, billing summaries, order search/filtering, CSV exports, cash collection tracking, delivery status, and refund requests
- Admin-only product camera capture, with a saved local photo and an on-device photo lighting/contrast/focus score shown on customer product cards when available

## Razorpay setup

Razorpay checkout is enabled only when the server has both `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Configure Razorpay test keys in the server environment before starting the app, then use Razorpay's test payment details. Keep the secret on the server only; never put it in `app.js`, HTML, or browser storage. The server creates the payment order, verifies Razorpay's signature and payment status, and only then records the order. The browser checkout script is loaded from Razorpay when a customer starts an online payment.

The admin billing summary separates net sales, confirmed collections, cash still due, and refunds awaiting processing. Cash-on-delivery orders count as collected only after the admin marks them collected. The CSV export includes customer, item, address, payment, refund, and order-status details for every order, regardless of the current list filters.

## Prototype limitations

This is a local demo, not a production commerce system. The requested admin password (`12345`) is checked by the local server, not shipped in customer-facing JavaScript; change it before any shared use. Customer passwords are scrypt-hashed and never stored as plaintext. Remembered sign-ins use revocable, hashed session tokens stored in a local server data file; they expire after 30 days. Customer delivery basics are stored in a local server data file. Password reset codes are printed to the server terminal; connect a trusted email delivery provider before using this flow beyond a local demo. The server binds only to `127.0.0.1`; it is not intended to be exposed to a network. Customers can cancel before dispatch and request returns after delivery; tracking reflects store-updated order stages and does not provide courier GPS location. Prepaid cancellation/return refunds require store review, and refund approval updates the demo order but does not issue a payout. Production use requires deployment hardening, a production database, email provider, and real refund processing.

The first launch after this update imports the expanded INR catalog into the local server data store.

The admin camera requires browser camera permission and a secure context (localhost is supported). Its photo score is a local visual estimate of lighting, contrast, and focus; it does not assess freshness, ripeness, or food safety, and no photo is sent to an external AI service.
