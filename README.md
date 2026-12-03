# Krishi Sahayi

A farm-to-consumer marketplace with farmer and shopper accounts, product listings, and order tracking.

## Free Cloudflare hosting

The production app uses a Cloudflare Worker for the API and D1 for accounts, listings, and orders. Workers do not spin down from inactivity. Cloudflare's free request and database limits apply; see [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

### One-time setup

1. Install Node.js 18 or newer, then run `npm install`.
2. Sign in to Cloudflare with `npx wrangler login`.
3. Create the free D1 database: `npx wrangler d1 create krishi-sahayi-db`.
4. Copy the returned database ID into `wrangler.jsonc` in place of `REPLACE_WITH_D1_DATABASE_ID`.
5. Create the tables: `npm run db:remote`.
6. Publish: `npm run deploy`.

Cloudflare prints the public `workers.dev` URL after deployment. Create separate farmer and shopper accounts in the app. Checkout automatically approves the order and routes it to the farmer account that listed the product.

## Run the local Node version

Run `npm start`, then open [http://127.0.0.1:4173](http://127.0.0.1:4173). This local version uses `server.js`; the deployed version uses `worker.js` and D1.

## Data and security

The Worker stores salted PBKDF2 password hashes, hashes session tokens before storing them, uses HttpOnly cookies, and scopes order access to the involved farmer and shopper. D1 is the source of truth for deployed data. Do not commit `data.json`, credentials, or API tokens.
