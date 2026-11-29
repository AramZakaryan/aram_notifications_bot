---
type: architecture
status: draft
system: Telegram bot in production
summary: Business requirements for adding /weather to the bot using current conditions from WeatherAPI.com and a personal API key.
entities: [Telegram bot, /weather command, weather, city, WeatherAPI.com, API key, command routing, default reply]
answers:
  - What does /weather do, and how does the user specify a city?
  - Which weather data does the bot display?
  - How does the bot handle a missing city, an unknown city or an unavailable provider?
  - How does the bot connect to WeatherAPI.com, and where is the key stored?
  - Which acceptance criteria verify the weather feature?
---

# Current weather by city in the Telegram bot

## Summary

This feature builds on [currency conversion](01-currency-exchange.md). The new `/weather <city>` command reports current conditions from WeatherAPI.com, which requires a personal API key. Existing commands continue to work, with the greeting and help text updated to mention weather.

## 1. Current behavior (AS IS)

After the currency conversion feature, the production bot:

- Greets users with a `/convert` example on `/start`.
- Converts currencies at the Frankfurter rate on `/convert <amount> <source currency> <target currency>`.
- Replies to other messages with `Happy to help! Choose a command:` and the command list.
- Keeps the bot token and webhook secret outside the repository.

## 2. Business goal (TO BE)

Give users a quick answer to an everyday question: what is the weather like in a particular city right now?

## 3. Participants

| Participant | Role |
|---|---|
| User | Messages the bot |
| Bot | Processes requests and replies to users |
| Telegram | Delivers messages |
| Frankfurter | Continues to supply currency exchange rates |
| WeatherAPI.com | Supplies current weather data at `https://api.weatherapi.com` |

## 4. User stories

- **US-1.** I want to enter a city name and see the current weather so I can decide what to wear or whether to go outside.
- **US-2.** I want to enter city names in English, including names with spaces such as `New York`.
- **US-3.** If I mistype a city name, I want the bot to tell me it could not find the city.
- **US-4.** As a new user, I want to discover the weather command in the greeting and command list.

## 5. Functional requirements

### FR-1. Extend command routing

Add a weather route. Keep the existing rules for case, the bot username suffix and extra spaces.

| First word | Use case |
|---|---|
| `/start` | Greeting (FR-3) |
| `/convert` | Existing currency conversion |
| `/weather` | Current weather (FR-2) |
| Anything else | Default reply (FR-4) |

### FR-2. Look up current weather (`/weather`)

Use `/weather <city>`, for example `/weather Paris`.

- **FR-2.1.** Treat all text after the command as the city name, including multiple words such as `New York`.
- **FR-2.2.** Accept city names in any language the provider recognizes, including at least English.
- **FR-2.3.** Accept city names with Unicode letters, accents, spaces, hyphens, apostrophes, commas and periods. Reject provider selectors, IP addresses and coordinates locally with the city-not-found reply.

| Field in a successful reply | Example |
|---|---|
| City and country as returned by the provider | `Paris, France` |
| Local time in the city | `2026-11-11 14:30` |
| Weather description in English | `Overcast` |
| Temperature in °C | `3°C` |
| Feels-like temperature in °C | `feels like -0.4°C` |
| Wind speed in km/h | `14.4 km/h` |
| Relative humidity | `81%` |

Example reply:

```text
🌤 Paris, France (2026-11-11 14:30)
Overcast, 3°C (feels like -0.4°C)
Wind 14.4 km/h, humidity 81%
```

| Error | Example | Bot reply |
|---|---|---|
| Missing city | `/weather` | `🤔 Please enter a city name.` followed by the format hint |
| City not found | `/weather Nowhereville` | `❌ Couldn't find the city “Nowhereville”.` followed by the format hint |
| Provider unavailable, invalid key or any other error | | `⚠️ The weather service is unavailable. Please try again later.` |

Format hint:

```text
Format: /weather <city>
Example: /weather Paris
```

### FR-3. Update the greeting

Mention both features and show an example of each command.

```text
👋 Hi, Anya! I can convert currencies and show you the current weather.
Try one of these commands:
/convert 100 USD EUR
/weather Paris
```

### FR-4. Update the default reply

Keep the required opening phrase and add the weather command to the list.

```text
Happy to help! Choose a command:
/convert <amount> <source currency> <target currency> — convert currencies, e.g. /convert 100 USD EUR
/weather <city> — current weather, e.g. /weather Paris
```

## 6. Weather service

| Item | Specification |
|---|---|
| Provider | WeatherAPI.com at `https://api.weatherapi.com` |
| Operation | `GET /v1/current.json?key=<key>&q=<city>&lang=en` |
| Authentication | Pass a personal API key in the `key` parameter. A free key is available after registration at `https://www.weatherapi.com/my/`. |
| Description language | `lang=en` returns conditions in English, for example `Overcast`. |
| Response fields used | `location.name`, `location.country`, `location.localtime`, `current.temp_c`, `current.feelslike_c`, `current.condition.text`, `current.wind_kph`, `current.humidity` |
| City not found | HTTP 400 with `{"error": {"code": 1006, "message": "No matching location found."}}` |
| Missing or invalid key | HTTP 401 with error code `1002` or `2006` |
| Cost | Free plan with a monthly request limit |

## 7. Non-functional requirements

- **NFR-1. Backward compatibility.** Preserve currency conversion behavior and existing replies except for the changes in FR-3 and FR-4.
- **NFR-2. API key security.** Store the WeatherAPI key outside the repository like the bot token. Commit only a template with a placeholder. Keep the key out of user replies and logs.
- **NFR-3. Reliability.** A weather service error must neither crash the bot nor interrupt other commands.
- **NFR-4. Response time.** Reply within a few seconds when the weather service is available.
- **NFR-5. Extensibility.** Adding the weather command must require no changes to the currency conversion use case or its rate-provider integration.

## 8. Acceptance criteria

| ID | Given / action | Expected result |
|---|---|---|
| AC-1 | Send `/weather Paris` | City, country, local time, English description, temperature, feels-like temperature, wind speed and humidity |
| AC-2 | Send `/weather New York` | Weather for New York. The entire multiword name is recognized. |
| AC-3 | Send `/Weather@<bot_username> Paris` in a group | Weather for Paris |
| AC-4 | Send `/weather` | `Please enter a city name` and the format hint |
| AC-5 | Send `/weather Nowhereville` | `Couldn't find the city “Nowhereville”.` and the format hint |
| AC-6 | Send `/weather Paris` with an invalid API key configured | `The weather service is unavailable. Please try again later`. The reply does not expose the key. |
| AC-7 | Send `/start` | Greeting with examples of `/convert` and `/weather` |
| AC-8 | Send `hello` | `Happy to help! Choose a command:` and exactly two options, `/convert` and `/weather` |
| AC-9 | Send `/convert 10 usd eur` | Same conversion behavior as before the weather feature |
| AC-10 | Search the repository for the weather API key | Only the placeholder in the secrets template is present. |

## 9. Use case diagrams

Use Mermaid to add the [weather lookup](../use-cases/user/uc-get-weather.png) sequence diagram. Show the response for each outcome: current conditions, a missing city name, an unknown city and an unavailable weather service (including an invalid API key).

Update the existing [greeting](../use-cases/user/uc-start-greeting.png) and [command list](../use-cases/user/uc-unrecognized-message.png) diagrams to include `/weather` alongside `/convert`.

Show the user and the bot as the two participants. For each diagram, deliver the editable Mermaid source (`.mmd`) and PNG with the same basename in `docs/use-cases/user/`.
