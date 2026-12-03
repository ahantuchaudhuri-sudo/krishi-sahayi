# Krishi Sahayi

A farm-to-consumer marketplace app. Run locally with Node.js 18+ using `npm start`, then visit `http://127.0.0.1:4173`.

## Deployment status

This source repository is public. Do not deploy the app publicly yet: its API currently allows unauthenticated reads and writes of the complete marketplace state. Add account-scoped authentication and data access before creating a public Render service. Marketplace data also needs persistent storage; Render’s default service filesystem is ephemeral.
