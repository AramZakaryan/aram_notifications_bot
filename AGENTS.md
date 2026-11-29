# Project instructions

This Telegram bot runs on Node.js 24 or later. Run `npm start` to start the Hono server on `127.0.0.1`. The default port is 4400. Set `PORT` to override it.

- `GET /health` returns `{"status":"ok"}`.
- `GET /echo?text=hello` returns `{"text":"hello"}`.
- `POST /telegram/webhook` verifies the Telegram secret header and logs each valid Telegram update as formatted JSON. For each new text message, it waits five seconds and sends `Your message received: <text>` back to the same chat using `TELEGRAM_BOT_TOKEN`.
- Run `npm run check` after changing TypeScript sources. Verify delivery with synthetic updates.

## Webhook setup

Set `TELEGRAM_WEBHOOK_SECRET` in the local environment or ignored `.env` file. Use a random secret of up to 256 letters, digits, underscores or hyphens. Keep the secret and bot token out of source control and logs.

Once the server and its public HTTPS tunnel are ready, set `PUBLIC_BASE_URL` to the public origin (including its external port) and `TELEGRAM_BOT_TOKEN` to the bot token. Run `npm run webhook:set` once to register the endpoint. Repeat when the address or secret changes. Starting the server does not register the webhook.
