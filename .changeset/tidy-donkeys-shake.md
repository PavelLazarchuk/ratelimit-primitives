---
'ratelimit-primitives': minor
---

`slidingWindowLog` now rejects a `maxEntries` below `limit` with a `TypeError` at construction.

The array of timestamps _is_ the count, so trimming it below `limit` erased live hits and let the limiter admit past its limit forever. `maxEntries` stays what it was meant to be — a memory guard against an oversized state arriving from a store — and is validated as such. Configurations that already passed `maxEntries >= limit` (including the `limit` default) are unaffected.
