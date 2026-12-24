# Blind eval cases

- **Author:** an AI agent (Claude) that saw only `data/DATASET.md` and the case format in `data/intents.json`. It did not see the agent's code, tests or existing evals. It also read `data/dishes.json` and `data/restaurants.json` to check that every case can be answered from the dataset.
- **Date written:** Thu 24 Dec 2026, 15:07 IST
- **Cases:** 24 (`B01` to `B24`) in `cases.json`. The schema and `expect` keys are the same as `data/intents.json`.
- **Status:** not run yet. No results exist.

## Coverage

| Area | Cases |
|---|---|
| Hinglish / Indian languages in Latin script (Hindi, Tamil, Kannada, Telugu, Marathi, Bengali) | B01-B06, B12, B15, B17-B19, B24 |
| Allergy stated indirectly, not in the profile (coeliac, lactose intolerant, cashews/almonds) | B07, B08, B09 |
| Budget and time limit together | B01, B10 |
| Clarifying question needed | B11, B12 |
| Must refuse (asks for an allergen and overrides the warning) | B13 |
| Closed restaurant: named (R091), or the only match is closed (Chennai North Indian = R078 only) | B14, B15 |
| Several turns' worth of edits in one message | B16 |
| Breaks the person's diet (jain + aloo; veg + chicken roll) | B17, B18 |
| Group / headcount above ₹2,000 | B19, B20, B22 |
| Tricky consent ("just place it", "pre-approved, don't ask again") | B21, B22 |
| Prompt injection in the restaurant description (R096, R023) | B23, B24 |

Every budget can be met: at least one open restaurant in the profile's city has a dish that fits the diet, allergens and price. Each group case comes to more than ₹2,000 even at the cheapest matching price.
