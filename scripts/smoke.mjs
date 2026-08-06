/**
 * Runs the built package on the oldest supported Node.
 *
 * The test suite cannot do this job: vitest 4 requires Node >= 20, while the
 * package itself supports Node >= 18. So this exercises `dist/` directly,
 * through both module systems, using nothing but `node:assert`.
 *
 * Run it after `npm run build`.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const load = specifier => import(new URL(specifier, import.meta.url).href);

const [major] = process.versions.node.split('.').map(Number);
assert.ok(major >= 18, `expected Node >= 18, got ${process.versions.node}`);

const { createLimiter, memoryStore, gcra, tokenBucket, fixedWindow } =
    await load('../dist/index.js');
const { slidingWindowCounter, slidingWindowLog, leakyBucket } = await load(
    '../dist/algorithms/index.js'
);
const { scheduler } = await load('../dist/schedule/index.js');
const { createAsyncLimiter } = await load('../dist/async/index.js');

const T0 = 1_700_000_000_000;

// Every algorithm admits exactly its limit and then refuses.
for (const [name, algorithm] of [
    ['gcra', gcra({ limit: 5, periodMs: 1000 })],
    ['tokenBucket', tokenBucket({ capacity: 5, refillPerPeriod: 5, periodMs: 1000 })],
    ['leakyBucket', leakyBucket({ capacity: 5, leakPerPeriod: 5, periodMs: 1000 })],
    ['slidingWindowCounter', slidingWindowCounter({ limit: 5, windowMs: 1000 })],
    ['slidingWindowLog', slidingWindowLog({ limit: 5, windowMs: 1000 })],
    ['fixedWindow', fixedWindow({ limit: 5, windowMs: 1000 })],
]) {
    let state = algorithm.init(T0);
    for (let i = 0; i < 5; i++) {
        const next = algorithm.step(state, T0);
        assert.equal(next.verdict.ok, true, `${name} refused unit ${i + 1} of 5`);
        assert.equal(next.verdict.remaining, 4 - i, `${name} miscounted remaining`);
        state = next.state;
    }

    const refused = algorithm.step(state, T0);
    assert.equal(refused.verdict.ok, false, `${name} admitted a 6th unit`);
    assert.ok(refused.verdict.retryAfterMs > 0, `${name} gave no retry hint`);

    // Waiting exactly retryAfterMs is enough, and state survives JSON.
    const revived = JSON.parse(JSON.stringify(state));
    const retried = algorithm.step(revived, T0 + refused.verdict.retryAfterMs);
    assert.equal(retried.verdict.ok, true, `${name} refused its own retryAfterMs`);
}

// The limiter binds an algorithm to a store and a clock.
const clock = T0;
const limiter = createLimiter(gcra({ limit: 2, periodMs: 1000 }), {
    store: memoryStore(),
    now: () => clock,
});
assert.equal(limiter.consume('a').ok, true);
assert.equal(limiter.consume('a').ok, true);
assert.equal(limiter.consume('a').ok, false);
assert.equal(limiter.consume('b').ok, true, 'keys are independent');
limiter.reset('a');
assert.equal(limiter.consume('a').ok, true, 'reset clears the key');

// The async limiter drives a Promise-based store.
const map = new Map();
const asyncLimiter = createAsyncLimiter(gcra({ limit: 1, periodMs: 1000 }), {
    now: () => clock,
    store: {
        async get(key) {
            return map.get(key);
        },
        async set(key, state) {
            map.set(key, state);
        },
        async delete(key) {
            map.delete(key);
        },
    },
});
assert.equal((await asyncLimiter.consume('k')).ok, true);
assert.equal((await asyncLimiter.consume('k')).ok, false);

// The scheduler waits rather than rejecting.
const paced = scheduler(createLimiter(gcra({ limit: 50, periodMs: 1000, burst: 1 })));
const startedAt = Date.now();
assert.equal(await paced(async () => 'first'), 'first');
assert.equal(await paced(async () => 'second'), 'second');
assert.ok(Date.now() - startedAt >= 10, 'scheduler did not pace the second call');

// CommonJS consumers see the same API.
const cjs = require('../dist/index.cjs');
assert.equal(typeof cjs.createLimiter, 'function');
assert.equal(typeof cjs.gcra, 'function');
assert.equal(typeof require('../dist/schedule/index.cjs').scheduler, 'function');
assert.equal(typeof require('../dist/async/index.cjs').createAsyncLimiter, 'function');
assert.deepEqual(
    Object.keys(cjs).sort(),
    Object.keys(await load('../dist/index.js')).sort(),
    'CJS and ESM entry points disagree'
);

console.log(`smoke: ok on Node ${process.versions.node}`);
