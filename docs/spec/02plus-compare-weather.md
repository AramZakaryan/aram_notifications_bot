# Compare current weather in two cities

**Status:** Implemented. Extends [current weather by city](02-weather.md).

A traveler choosing between two destinations can send one Telegram command to see the current conditions in both places, which is warmer, and where the wind is stronger.

## Command and outcomes

Accept `/compare <first city> | <second city>`. Require exactly one vertical bar and a nonempty name on each side. Trim surrounding spaces and preserve multiword names. Apply the same command casing, bot username suffix and city-name rules as `/weather`. Validate both names before either lookup. For malformed input or a disallowed selector, reply:

```text
Please enter two city names separated by |.
Format: /compare <first city> | <second city>
Example: /compare New York | Los Angeles
```

For each successful lookup, show the provider’s city, country, English condition, temperature in °C and wind in km/h. Keep the cities in input order even if the second lookup finishes first. For example, with these sample readings:

```text
Paris, France — Clear, 18°C, wind 20 km/h
London, United Kingdom — Cloudy, 13°C, wind 12 km/h
Paris is 5°C warmer. Wind is 8 km/h stronger in Paris.
```

Compare temperature and wind independently, using absolute differences. For a tie, use “Both cities have the same temperature.” or “Wind speed is the same in both cities.” For two identical names after trimming and case folding, reuse one lookup and apply the same tie rules.

If a city is unknown, show “Couldn't find the city “<city>”.” for that side. For a provider error, show “Weather unavailable for <city>. Please try again later.” Keep any successful reading. If both lookups fail, show each city's outcome in order. Include the comparison only when both readings are available. Send one English reply for the command.

## Implementation

Presentation parses the command, requests the typing indicator, formats the final text and calls the Telegram adapter. Application validates the pair, starts the two distinct weather lookups concurrently and returns each outcome and any differences as data. Reuse the existing WeatherAPI adapter, API key and city validation. No database or additional provider is required.

Update both versions of the greeting (with and without a first name) to mention weather comparison and show `/compare Paris | London` alongside the existing examples. Append this line to the default command list:

```text
/compare <first city> | <second city> — compare weather, e.g. /compare Paris | London
```

## Acceptance criteria

| Case | Expected result |
|---|---|
| Different temperatures and winds | Both readings appear in input order. Each difference names the correct city, including when the cooler city is windier. |
| Equal temperatures or equal winds | Show the tie for that measurement and compare the other independently. |
| `/COMPARE@MyBot New York  \|  Los Angeles` | Resolve both full names and return one reply to the originating chat and topic. |
| Missing city, missing or extra separator, or `/compare Paris \| auto:ip` | Show format guidance and make zero provider requests. |
| Same city twice with different casing | One provider request. A successful lookup produces two equal readings. |
| One unknown city or one timed-out lookup | Show the other city's reading and the failed city's reason, regardless of which side failed. |
| Both lookups fail | Report both outcomes without inventing readings or differences. |
| `/start`, ordinary text or a sticker | The greeting shows all three examples. The default reply lists only `/convert`, `/weather` and `/compare`. |

Use mocked readings and failures in acceptance tests so results are independent of live weather.

## Diagrams

[User scenario](../use-cases/user/uc-compare-weather.png) · [Command components](../c4/components-commands.png) · [Technical sequence](../../.agents/weather-comparison-without-queue.png)
