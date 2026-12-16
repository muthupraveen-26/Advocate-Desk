# Razorpay Payment Setup — ₹10 Document Download

This guide explains how to get test-mode payments working locally, and how to
switch to live mode later. **No test credentials are invented by the app** — you
must generate your own keys from the Razorpay Dashboard.

## How the ₹10 payment works

1. A document generated from a template is locked (`UNPAID`): preview and editing
   are allowed, but **DOCX/PDF download requires one ₹10 payment** (1000 paise, INR).
2. The web app asks the API to create a Razorpay **order** on the server
   (`POST /api/v1/document-payments/order` with `{ documentId }`).
3. Razorpay official Checkout (loaded from `checkout.razorpay.com`) opens in test
   mode with test cards such as `4111 1111 1111 1111` (or UPI `success@razorpay`),
   any future expiry, any CVV.
4. On success the Checkout handler returns razorpay order/payment/signature; the
   app sends them to `POST /api/v1/document-payments/verify`. **The frontend never
   unlocks anything on its own** — the backend recomputes the HMAC signature with
   the key secret, optionally fetches the payment from Razorpay, and only then:
   - marks the `DocumentPayment` `SUCCESSFUL`,
   - sets the document `paymentStatus=PAID`,
   - grants the revision entitlement: **2 free committed revisions, valid for 12
     hours from the verified payment timestamp** (`revisionLimit=2`,
     `revisionsUsed=0`, `revisionExpiresAt=paidAt+12h`).
5. A webhook endpoint also exists (`POST /api/v1/document-payments/webhook`)
   accepting `payment.captured` / `order.paid` / `payment.failed` with an
   HMAC-SHA256 signature check against `RAZORPAY_WEBHOOK_SECRET`.

## Test mode setup (start here)

1. Log in to the Razorpay Dashboard → make sure the **Test mode** toggle (top of
   the dashboard) is ON.
2. **Settings → API Keys → Generate Test Key.** You get:
   - `RAZORPAY_KEY_ID` — starts with `rzp_test_…`
   - `RAZORPAY_KEY_SECRET` — shown **once** at generation.
3. Put them in `api/.env`:
   ```
   RAZORPAY_MODE=test
   RAZORPAY_KEY_ID=rzp_test_<your_test_key_id>
   RAZORPAY_KEY_SECRET=your_test_key_secret
   RAZORPAY_WEBHOOK_SECRET=optional_but_recommended
   ```
4. Restart the API (`npm run start:dev` in `api/`).
5. Check configuration in the app: the payment panel reads
   `GET /api/v1/document-payments/config` and shows the test-mode message. If
   keys are missing you see a configuration notice instead of a checkout.
6. Try a ₹10 payment with the **test card** `4111 1111 1111 1111`, any future
   expiry, any CVV, any name (or UPI `success@razorpay` in test mode). No real
   money moves. The download unlocks after the payment record is verified
   server-side.
7. In the Dashboard under **Test mode → Payments** you should see the captured
   ₹10 payment matching the `receipt` (`doc_<documentId>_…`).

### Test UPI payment instructions

In Razorpay test mode, use UPI ID `success@razorpay` to simulate a successful
payment or `failure@razorpay` to simulate a failure. This is the documented
Razorpay test UPI flow — nothing is charged.

### Webhook (optional, recommended)

1. Dashboard → Settings → Webhooks → Add new webhook:
   - URL: `https://<your-public-url>/api/v1/document-payments/webhook`
   - Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.created`
     (and optionally `payment.authorized`, `payment.refunded`).
2. Copy the generated secret into `RAZORPAY_WEBHOOK_SECRET` in `api/.env`.
3. The endpoint stores every delivery (`PaymentWebhookLog`, with whether the
   signature verified) and 401-rejects bad signatures. Captured/paid events are
   validated against the stored order amount and currency before unlocking the
   document. Deliveries are idempotent by event ID, and refund events are matched
   back to the payment by Razorpay payment ID even when the refund payload does
   not include the order ID.

## Guard rails built into the code

- `RAZORPAY_MODE` defaults to `test`. Live mode requires *both* an explicit
  `RAZORPAY_MODE=live` **and** a `rzp_live_` key; any mismatch (test key in live
  mode or live key in test mode) surfaces a warning in the config endpoint and
  blocks order creation.
- Verification accepts both camelCase and the snake_case fields the Checkout
  handler actually emits (`razorpay_order_id`, `razorpay_payment_id`,
  `razorpay_signature`) — the earlier bug where verification always failed.
- Frontend success callbacks are advisory only; the unlock state comes from
  `GET /api/v1/document-payments/documents/:id` after server verification.
- No simulated/fake payments exist anywhere in the codebase.

## Switching to live mode

1. Complete Razorpay KYC so live mode is available on the account.
2. Dashboard → switch the mode toggle to **Live** → Settings → API Keys →
   Generate Live Key (`rzp_live_…`).
3. In the API host's **secret manager** (never in source control) set:
   ```
   RAZORPAY_MODE=live
   RAZORPAY_KEY_ID=rzp_live_<your_live_key_id>
   RAZORPAY_KEY_SECRET=your_live_key_secret
   RAZORPAY_WEBHOOK_SECRET=your_live_webhook_secret
   ```
4. Create a **new live webhook** (the test webhook secret is mode-specific).
   URL: `https://<YOUR-API-HOST>/api/v1/document-payments/webhook`
   Events: `payment.captured`, `payment.failed`, `order.paid`.
5. Redeploy. Production startup refuses `RAZORPAY_MODE=test`; confirm
   Admin → System Health shows Razorpay Live `Configured` and Webhooks
   `Verified` after the first signed delivery.
6. Existing documents stay PAID/UNPAID as recorded; a new payment on the same
   document is only ever requested when the document required it and is not
   already PAID. Recharging after revision expiry/limit is always an explicit
   user action — the app never auto-charges.
7. Secrets live only in `api/.env` (server side). The web app receives only the
   public `keyId`; it never touches the key secret.
