# Krishi Sahayi

A farm-to-consumer marketplace with farmer and shopper accounts, live product listings, and order tracking.

## Run locally

Requires Node.js 18 or newer.

```sh
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173).

## Deploy on Render

This repository includes `render.yaml` for a Render Blueprint deployment. It runs the API and app together, configures a health check, and mounts a persistent disk for account and order data.

1. In Render, choose **New → Blueprint** and connect this repository.
2. Review the service and disk charges before applying the Blueprint.
3. After deploy, open the Render service URL and create farmer and shopper accounts.

The Blueprint uses Render's paid Starter web service and a 1 GB persistent disk. The current list price is about **$7.25/month** ($7 service + $0.25 disk), before any applicable tax or other usage charges. A free service's filesystem is ephemeral and would lose account/order data on restarts.

## API behavior

- Passwords are stored as salted scrypt hashes.
- Sessions use HttpOnly cookies.
- Shoppers see their own orders; farmers see orders assigned to them.
- New orders are automatically approved and routed to the relevant farmer account.
- The `/api/health` endpoint is the Render health check.

Do not commit `data.json`; it contains live account and marketplace data.
