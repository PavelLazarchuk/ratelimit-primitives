---
'ratelimit-primitives': patch
---

`createLimiter` and `createAsyncLimiter` no longer write to the store when a `consume` is rejected.

Algorithms return the state unchanged when they deny a request, so the write was a pure round trip — meaningful on stores that bill or persist per write (KV, Durable Objects, Redis) and exactly the case that spikes when a key is being hammered.
