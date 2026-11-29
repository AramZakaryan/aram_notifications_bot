---
type: architecture
status: draft
system: Telegram bot in production
summary: Business requirements for extending the bot with /start, /convert, a default reply and exchange rates from Frankfurter.
entities: [Telegram bot, /start command, /convert command, command routing, default reply, currency conversion, exchange rate, Frankfurter API, ISO 4217]
answers:
  - Which commands and replies does the currency conversion feature support?
  - How does the bot respond to ordinary messages and unknown commands?
  - How does a user request a conversion, and which input errors does the bot handle?
  - Where does the bot get exchange rates, and what happens if the service is unavailable?
  - Which acceptance criteria verify the feature?
---

# Telegram bot commands and currency conversion

## Summary

This feature introduces a greeting, currency conversion using Frankfurter’s free exchange rates, and a command list for unrecognized messages. The requirements describe what users and the business expect. The development team chooses the implementation unless a requirement specifies it.

## 1. Current behavior (AS IS)

The production bot verifies the secret on incoming Telegram webhook requests. Five seconds after each text message, it replies with `Your message received: <text>`. It echoes commands such as `/start` as ordinary text. Telegram is its only external service.

## 2. Business goal (TO BE)

1. Welcome new users and show them how to use the bot.
2. Convert amounts between currencies at the latest available rate.
3. Show the available commands whenever the bot receives a message it cannot interpret.

## 3. Participants

| Participant | Role |
|---|---|
| User | Messages the bot privately or in a group where the bot is present |
| Bot | Processes requests and replies to users |
| Telegram | Delivers messages |
| Frankfurter | Supplies exchange rates at `https://api.frankfurter.dev` |

## 4. User stories

- **US-1.** As a new user, I want a greeting and an example so I can see what the bot does.
- **US-2.** I want to enter an amount and two currencies and get a conversion at the current rate without looking it up myself.
- **US-3.** When the bot cannot interpret my message, I want a list of commands so I know what to try next.
- **US-4.** When I enter an invalid amount or currency, I want a reply that helps me correct my request.

## 5. Functional requirements

### FR-1. Route incoming messages

| First word or message type | Use case |
|---|---|
| `/start` | Greeting (FR-2) |
| `/convert` | Currency conversion (FR-3) |
| Ordinary text, an unknown command such as `/foo`, or a message without text such as a sticker or photo | Default reply (FR-4) |

- **FR-1.1.** Match commands case-insensitively, including `/START` and `/Convert`.
- **FR-1.2.** Accept commands addressed to the bot in a group, such as `/convert@MyBot`.
- **FR-1.3.** Ignore extra spaces before, after and between words.
- **FR-1.4.** Ignore updates without a new message, including edits, without sending a reply to the user.
- **FR-1.5.** Remove the echo reply and the five-second delay.

### FR-2. Greet the user (`/start`)

Use the first name from the user's Telegram profile and show a conversion example.

```text
👋 Hi, Anya! I can convert currencies.
Enter an amount and two currencies, for example:
/convert 100 USD EUR
```

- **FR-2.1.** If the profile has no first name, begin with `👋 Hi!`.

### FR-3. Convert currency (`/convert`)

The command takes three arguments in order: `/convert <amount> <source currency> <target currency>`. For example, `/convert 100 USD EUR`.

| Argument | Rules |
|---|---|
| Amount | A positive number. Accept a decimal point or comma (`12.5` or `12,5`). Reject zero, negative values and text. |
| Currencies | Accept case-insensitive alphabetic codes such as the ISO 4217 codes `USD`, `EUR` and `RUB`. The specification also lists supported cryptocurrencies such as `BTC`. |

A successful reply shows the converted amount, the date of the rate and the rate itself.

```text
💱 100 USD = 89.318 EUR
Exchange rate on 2026-11-10: 1 USD = 0.89318 EUR
```

- **FR-3.1.** Round the converted amount to at most four decimal places and group thousands, as in `1,152.375`.
- **FR-3.2.** Show the rate date returned by the provider. On weekends and holidays it may differ from today's date.
- **FR-3.3.** Use a rate of 1 when the source and target currencies match.

| Error | Example | Bot reply |
|---|---|---|
| Missing arguments or malformed amount or currency code | `/convert`, `/convert abc USD EUR`, `/convert 100 USD` | `🤔 I couldn't understand the request.` followed by the format hint |
| Provider does not recognize a currency | `/convert 100 USD XXX` | `❌ Unknown currency (…).` followed by the format hint |
| Provider is unavailable or returns a service error | | `⚠️ The exchange rate service is unavailable. Please try again later.` |

Format hint:

```text
Format: /convert <amount> <source currency> <target currency>
Example: /convert 100 USD EUR
```

### FR-4. Default reply

For every message outside FR-2 and FR-3, use the required opening phrase and list the commands.

```text
Happy to help! Choose a command:
/convert <amount> <source currency> <target currency> — convert currencies, e.g. /convert 100 USD EUR
```

## 6. Exchange-rate service

| Item | Specification |
|---|---|
| Provider | Frankfurter at `https://api.frankfurter.dev` |
| Operation | `GET /v2/rate/{from}/{to}`, for example `GET /v2/rate/usd/eur` |
| Authentication | None required |
| Success | `{"date": "2026-11-10", "base": "USD", "quote": "EUR", "rate": 0.89318}` |
| Unknown currency | HTTP 422 with `{"status": 422, "message": "invalid currency: XXX"}` |
| Cost | Free |

## 7. Non-functional requirements

- **NFR-1. Reliability.** User input must never crash the bot. Acknowledge Telegram updates with a successful HTTP status so Telegram does not resend the same message.
- **NFR-2. Security.** Reject requests without the correct webhook secret. Keep the bot token and webhook secret outside the repository.
- **NFR-3. Response time.** Send greetings and default replies almost immediately. Complete conversions within a few seconds when Frankfurter is available.
- **NFR-4. Language.** Send all bot replies in English.
- **NFR-5. Extensibility.** Adding a command should require only a new route and use case, without rewriting existing use cases.

## 8. Acceptance criteria

| ID | Given / action | Expected result |
|---|---|---|
| AC-1 | Send `/start` | Greeting with the user's name and the example `/convert 100 USD EUR` |
| AC-2 | Send `hello` | `Happy to help! Choose a command:` followed by the usage example for `/convert` as the only option |
| AC-3 | Send `/foo` | Same reply as AC-2 |
| AC-4 | Send a sticker | Same reply as AC-2 |
| AC-5 | Send `/convert 100 usd eur` | Amount in EUR, rate date and value of 1 USD in EUR |
| AC-6 | Send `/convert@<bot_username> 12,5 EUR RUB` in a group | Conversion of 12.5 EUR to RUB |
| AC-7 | Send `/convert abc USD EUR` or `/convert` | `I couldn't understand the request` and the format hint |
| AC-8 | Send `/convert 100 USD XXX` | `Unknown currency` and the format hint |
| AC-9 | Send a valid conversion request while the rate service is unavailable | `The exchange rate service is unavailable. Please try again later` |
| AC-10 | Send a webhook request with an invalid secret | Request rejected. No message sent to the user. |
| AC-11 | Send any message | The old `Your message received: <text>` reply is gone. |

## 9. Use case diagrams

Create three user-facing sequence diagrams with Archify:

- [Greeting](../use-cases/user/uc-start-greeting.html) — show the response to `/start` with and without a first name.
- [Currency conversion](../use-cases/user/uc-convert-currency.html) — show a successful conversion, matching currencies, invalid input, an unknown currency and an unavailable rate service.
- [Unrecognized message](../use-cases/user/uc-unrecognized-message.html) — show how ordinary text, unknown commands and messages without text lead to the command list.

Show the user and the bot as the two participants. For each diagram, deliver the editable Archify JSON, standalone HTML and PNG with the same basename in `docs/use-cases/user/`.
