# ratelimit-primitives

## 1.1.2

### Patch Changes

- 23d4899: The development toolchain moves to Vitest 5, tsup 9, size-limit 14 and Changesets 3, with minor updates across ESLint, Prettier and typescript-eslint. TypeScript stays on 6.0 because typescript-eslint does not support 6.1 and later yet.
  
  npm audit reports no vulnerabilities.

## 1.1.1

### Patch Changes

- d6d85b0: Clock-skew and `retryAfterMs` fixes.

    - `slidingWindowLog` trims an oversized state to its newest `maxEntries` hits before evaluating it, so a bloated state from a store costs O(`maxEntries`) per call. A rejection still returns the state it was given.
    - `tokenBucket` (and `leakyBucket`) never move `updatedAt` backwards, so a caller whose clock lags behind can no longer make the next caller count the same refill twice. Its `retryAfterMs` and `resetAfterMs` include the lag. `slidingWindowLog` never records a hit older than its newest.
    - `retryAfterMs` is a whole number of milliseconds in every algorithm; `gcra`, `slidingWindowLog` and `fixedWindow` used to return fractions.

## 1.1.0

### Minor Changes

- c901535: `slidingWindowLog` now rejects a `maxEntries` below `limit` with a `TypeError` at construction.

    The array of timestamps _is_ the count, so trimming it below `limit` erased live hits and let the limiter admit past its limit forever. `maxEntries` stays what it was meant to be — a memory guard against an oversized state arriving from a store — and is validated as such. Configurations that already passed `maxEntries >= limit` (including the `limit` default) are unaffected.

### Patch Changes

- c901535: `createLimiter` and `createAsyncLimiter` no longer write to the store when a `consume` is rejected.

    Algorithms return the state unchanged when they deny a request, so the write was a pure round trip — meaningful on stores that bill or persist per write (KV, Durable Objects, Redis) and exactly the case that spikes when a key is being hammered.

## 1.0.0

### Major Changes

- Initial release.
- TypeScript support.
- Documentation.
