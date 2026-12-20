<img width="1326" height="746" alt="Screenshot 2026-12-20 at 1 21 56 AM" src="https://github.com/user-attachments/assets/fe7e6de4-df52-48d8-8968-ef7b976074e6" />
https://ahantuchaudhuri-sudo.github.io/krishi-sahayi/

# 🌾 KrishiSahayi

> Bridging the gap between farmers and consumers, one harvest at a time.

Your project description here...
















# Krishi Sahayi

A farm-to-consumer marketplace with farmer and shopper accounts, product listings, and order tracking.

## Free Cloudflare hosting

The production app uses a Cloudflare Worker for the API and D1 for accounts, listings, and orders. Workers do not spin down from inactivity. Cloudflare's free request and database limits apply; see [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

### One-time setup

1. Install Node.js 18 or newer, then run `npm install`.
2. Sign in to Cloudflare with `npx wrangler login` (or connect this public repo under Workers & Pages).
3. The free D1 database `krishi-sahayi-db` is already provisioned and bound in `wrangler.jsonc`.
4. Create the tables once with `npm run db:remote`.
5. Publish with `npm run deploy`.

Cloudflare prints the public `workers.dev` URL after deployment. Create separate farmer and shopper accounts in the app. Checkout automatically approves the order and routes it to the farmer account that listed the product.

## Run the local Node version

Run `npm start`, then open [http://127.0.0.1:4173](http://127.0.0.1:4173). This local version uses `server.js`; the deployed version uses `worker.js` and D1.

## Data and security

The Worker stores salted PBKDF2 password hashes, hashes session tokens before storing them, uses HttpOnly cookies, and scopes order access to the involved farmer and shopper. D1 is the source of truth for deployed data. Do not commit `data.json`, credentials, or API tokens.

## Run a self-hosted Docker copy

This is a separate copy of the app. Its data does not automatically sync with the live Cloudflare D1 database.

1. Install Docker Desktop or Docker Engine with Compose.
2. In this folder run `docker compose up --build -d`.
3. Open [http://127.0.0.1:4173](http://127.0.0.1:4173).

Docker saves the local copy's accounts and orders in the named `krishi-sahayi-data` volume on the computer running Docker. `docker compose down` keeps that volume; `docker compose down --volumes` deletes it. A Docker volume protects data from container replacement, not from loss or failure of the computer. Make separate backups:

```sh
mkdir -p backups
docker compose exec -T krishi-sahayi cat /data/data.json > "backups/krishi-sahayi-$(date +%F).json"
```

Keep backups somewhere separate, such as an external drive or a private cloud account. Backup files contain account and order data; they are ignored by Git.
