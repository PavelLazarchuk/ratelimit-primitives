---
'ratelimit-primitives': patch
---

Clock-skew and `retryAfterMs` fixes.

- `slidingWindowLog` trims an oversized state to its newest `maxEntries` hits before evaluating it, so a bloated state from a store costs O(`maxEntries`) per call. A rejection still returns the state it was given.
- `tokenBucket` (and `leakyBucket`) never move `updatedAt` backwards, so a caller whose clock lags behind can no longer make the next caller count the same refill twice. Its `retryAfterMs` and `resetAfterMs` include the lag. `slidingWindowLog` never records a hit older than its newest.
- `retryAfterMs` is a whole number of milliseconds in every algorithm; `gcra`, `slidingWindowLog` and `fixedWindow` used to return fractions.
