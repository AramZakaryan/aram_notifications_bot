# Project instructions

This Telegram bot runs on Node.js 24 or later. Install dependencies with `pnpm install --frozen-lockfile`. Run `pnpm start` to start the Hono server on `127.0.0.1`. The default port is 4400. Set `PORT` to override it.

- `GET /health` returns `{"status":"ok"}`.
- `GET /echo?text=hello` returns `{"text":"hello"}`.
- `POST /telegram/webhook` verifies the Telegram secret and handles new messages with `/start`, `/convert`, `/weather` or the command list. Edited messages are ignored.
- Run `pnpm run check` after changing TypeScript sources. Run `pnpm test` to exercise the webhook with synthetic updates and mocked providers.

## Project structure

| Path | Purpose |
| --- | --- |
| `src/index.ts` | Server entry point. Reads the port and webhook secret, then starts the HTTP server. |
| `src/presentation/http-server.ts` | Creates the Hono app, mounts its routes and starts the Node.js listener. |
| `src/presentation/routes/general.ts` | Handles the health check and HTTP echo endpoints. |
| `src/presentation/routes/telegram.ts` | Verifies incoming webhook requests, validates updates and delivers command replies to the original chat and topic. |
| `src/presentation/commands.ts` | Routes commands and formats Telegram replies in English. |
| `src/application/` | Validates conversion and weather requests and returns channel-independent results. |
| `src/adapters/` | Calls Telegram, Frankfurter and WeatherAPI.com. |
| `src/adapters/telegram-delivery.ts` | Claims update IDs and stores pending replies in SQLite. Retries honor Telegram rate limits and resume after restart. |
| `src/config/webhook.ts` | Defines the webhook path and validates the secret used by the server and registration CLI. |
| `src/cli/set-webhook.ts` | Entry point for registering the public webhook URL with Telegram. |
| `docs/spec/` | Requirements and acceptance criteria for currency conversion and weather lookup. |
| `docs/use-cases/user/` | Mermaid sequence diagrams for the user scenarios in the specifications. |
| `docs/c4/` | Architecture diagrams covering system context, containers, components and deployment. |

Both diagram directories contain editable Mermaid source (`.mmd`) and PNG previews with matching basenames.
At the repository root, `package.json` defines scripts and dependencies, `pnpm-lock.yaml` pins dependency versions, `.nvmrc` selects the Node.js version, and `tsconfig.json` configures TypeScript. See `.env.example` for the environment variables used by the bot.

## Webhook setup

Set `TELEGRAM_WEBHOOK_SECRET` in the local environment or ignored `.env` file. Use a random secret of up to 256 letters, digits, underscores or hyphens. Keep the secret and bot token out of source control and logs.

Once the server and its public HTTPS tunnel are ready, set `PUBLIC_BASE_URL` to the public origin (including its external port) and `TELEGRAM_BOT_TOKEN` to the bot token. Run `pnpm run webhook:set` once to register the endpoint. Repeat when the address or secret changes. Starting the server does not register the webhook.

Set `WEATHER_API_KEY` for weather lookups. Currency conversion uses Frankfurter without a key. Set `TELEGRAM_BOT_USERNAME` to the bot username without @ to ignore group commands addressed to other bots.

## Reply delivery

Run one bot per working directory and keep its private `.bot-data/` directory on persistent storage across restarts. The webhook reserves the update ID before command execution and saves the prepared reply before acknowledging a deferred delivery. A local timer checks for due replies every second. A 429 from either Telegram method pauses replies and typing actions across all chats for at least `retry_after`, including after restart. Replies remain pending. Typing actions are skipped. Network and server failures during reply delivery use exponential backoff. Accepted chunks are removed from the pending reply. Completed records retain only delivery metadata for 48 hours.

Logs include delivery outcomes, update IDs, numeric error codes and retry delays. A timeout or process crash after Telegram accepts a message but before local confirmation can still cause a duplicate.
