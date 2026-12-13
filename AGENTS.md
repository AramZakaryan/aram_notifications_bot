# Project instructions

This Telegram bot runs on Node.js 24 or later. Install dependencies with `pnpm install --frozen-lockfile`. Run `pnpm start` to start the Hono server on `127.0.0.1`. The default port is 4400. Set `PORT` to override it.

- `GET /health` returns `{"status":"ok"}`.
- `GET /echo?text=hello` returns `{"text":"hello"}`.
- `POST /telegram/webhook` verifies the Telegram secret and handles new messages with `/start`, `/convert`, `/weather`, `/compare` or the command list. Edited messages are ignored.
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
| `src/config/webhook.ts` | Defines the webhook path and validates the secret used by the server and registration CLI. |
| `src/cli/set-webhook.ts` | Entry point for registering the public webhook URL with Telegram. |
| `docs/spec/` | Requirements and acceptance criteria for currency conversion and weather lookup. |
| `docs/use-cases/user/` | Mermaid sequence diagrams for the user scenarios in the specifications. |
| `docs/c4/` | Architecture diagrams covering system context, containers, components and deployment. |
| `docs/deployment/` | Sequence diagram for automatic deployments from GitHub to Render. |

All diagram directories contain editable Mermaid source (`.mmd`) and PNG previews with matching basenames.
At the repository root, `package.json` defines scripts and dependencies, `pnpm-lock.yaml` pins dependency versions, `.nvmrc` selects the Node.js version, and `tsconfig.json` configures TypeScript. See `.env.example` for the environment variables used by the bot.

## Webhook setup

Set `TELEGRAM_WEBHOOK_SECRET` in the local environment or ignored `.env.local` file. Use a random secret of up to 256 letters, digits, underscores or hyphens. Keep the secret and bot token out of source control and logs.

For [local testing](docs/c4/deployment-local.png) through a public HTTPS tunnel, set `PUBLIC_BASE_URL` to the public origin (including its external port) and `TELEGRAM_BOT_TOKEN` to the bot token. Run `pnpm run webhook:set` once to register the endpoint. Repeat when the address or secret changes. Starting the server does not register the webhook.

Set `WEATHER_API_KEY` for weather lookups. Currency conversion uses Frankfurter without a key. Set `TELEGRAM_BOT_USERNAME` to the bot username without @ to ignore group commands addressed to other bots.

## Reply delivery

The webhook sends each reply directly to Telegram during request handling. Logs record delivery outcomes and update IDs. A failed send is logged and the webhook acknowledges the update.

## Render deployment

Connect this repository as a Render Blueprint using `render.yaml`. See the [Render deployment diagram](docs/c4/deployment-render.png) and [automatic deployment sequence](docs/deployment/render-deployment.png).

In the web service, open **Environment → Secret Files** and create a file named `.env.local`. Include `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` and `WEATHER_API_KEY`. Optionally set `TELEGRAM_BOT_USERNAME` without the leading `@`. Keep secret values out of Git and the Blueprint. Render supplies `PORT`. Only the registration CLI needs `PUBLIC_BASE_URL`.

The start script loads `.env.local` from the service root. Existing environment variables take precedence over file values. When migrating, verify the file contents before removing duplicate keys from **Environment Variables**. Deploy the changes to apply them.

Each push to `main` triggers a Render build. Corepack uses the pnpm version from `package.json`. The build installs dependencies, checks TypeScript and runs the tests in order. A failed step stops deployment. On Render the server listens on `0.0.0.0` using the assigned `PORT`. Render checks `/health` before routing traffic.

After the first successful deploy or a change to the public URL or webhook secret, run `PUBLIC_BASE_URL=https://your-service.onrender.com pnpm run webhook:set` locally with the same bot token and secret as Render. Replace the example URL with the actual Render origin. Telegram sends updates to the most recently registered endpoint. Register the Render URL again after testing with a local tunnel.
