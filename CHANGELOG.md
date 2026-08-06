# ratelimit-primitives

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
