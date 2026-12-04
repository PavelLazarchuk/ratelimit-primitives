import type { Algorithm, Verdict } from '../core/types';
import { assertPositive, toCost, units } from '../core/validate';

export interface SlidingWindowLogOptions {
    limit: number;
    windowMs: number;
    maxEntries?: number;
}

export interface SlidingWindowLogState {
    hits: number[];
}

/**
 * Keeps a timestamp per admitted unit and prunes expired ones on every step.
 * Exact — no approximation, no boundary artefacts.
 *
 * The price is memory: state is O(limit) per key and is by far the largest of
 * any algorithm here, so it is a poor fit for stores that serialize on every
 * request (KV, a Postgres row, a Durable Object write). At `limit: 1000` the
 * state is a thousand-element array read and written per call. Use it when
 * exactness matters more than throughput, otherwise use `gcra`.
 *
 * Fractional costs are rounded up: the state is a list of timestamps, so a unit
 * is indivisible here.
 *
 * `maxEntries` (default `limit`) is a memory guard against an oversized state
 * arriving from a store — it must be at least `limit`, because the array *is*
 * the count: trimming it below `limit` would erase live hits and admit past the
 * limit forever.
 */
export function slidingWindowLog(
    options: SlidingWindowLogOptions
): Algorithm<SlidingWindowLogState> {
    const limit = assertPositive(options.limit, 'limit');
    const windowMs = assertPositive(options.windowMs, 'windowMs');
    const maxEntries = assertPositive(options.maxEntries ?? limit, 'maxEntries');

    if (maxEntries < limit) {
        throw new TypeError(
            `ratelimit-primitives: maxEntries must be at least limit, received ${String(maxEntries)} < ${String(limit)}`
        );
    }

    function evaluate(state: SlidingWindowLogState, now: number, cost?: number) {
        const n = Math.ceil(toCost(cost));
        const cutoff = now - windowMs;
        const source = state.hits.length > maxEntries ? state.hits.slice(-maxEntries) : state.hits;
        const live = source.filter(hit => hit > cutoff);
        const newest = live[live.length - 1];
        const resetAfterMs = newest === undefined ? 0 : newest + windowMs - now;

        if (live.length + n > limit) {
            const expiring = Math.ceil(live.length + n - limit);
            const pivot = live[expiring - 1];
            const verdict: Verdict = {
                ok: false,
                remaining: units(limit - live.length),
                retryAfterMs: pivot === undefined ? Infinity : Math.ceil(pivot + windowMs - now),
                resetAfterMs,
            };
            return { state, verdict };
        }

        const hits = live.concat(new Array<number>(n).fill(Math.max(newest ?? now, now)));

        const verdict: Verdict = {
            ok: true,
            remaining: units(limit - hits.length),
            retryAfterMs: 0,
            resetAfterMs: windowMs,
        };
        return { state: { hits }, verdict };
    }

    return {
        init: () => ({ hits: [] }),
        step: evaluate,
        peek: (state, now, cost) => evaluate(state, now, cost).verdict,
    };
}
