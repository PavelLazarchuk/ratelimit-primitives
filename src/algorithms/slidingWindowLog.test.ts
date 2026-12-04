import { describe, expect, it } from 'vitest';

import { slidingWindowLog } from './slidingWindowLog';

const T0 = 1_000_000;

describe('slidingWindowLog', () => {
    it('is exact — each admitted unit frees up exactly one window later', () => {
        const algorithm = slidingWindowLog({ limit: 3, windowMs: 1000 });
        let state = algorithm.init(T0);

        state = algorithm.step(state, T0).state;
        state = algorithm.step(state, T0 + 400).state;
        state = algorithm.step(state, T0 + 800).state;

        expect(algorithm.peek(state, T0 + 900).ok).toBe(false);
        expect(algorithm.peek(state, T0 + 1000).ok).toBe(true);
        expect(algorithm.peek(state, T0 + 1001).remaining).toBe(0);
        expect(algorithm.peek(state, T0 + 1401).remaining).toBe(1);
    });

    it('prunes expired timestamps on every step', () => {
        const algorithm = slidingWindowLog({ limit: 3, windowMs: 1000 });
        const state = { hits: [T0, T0 + 100, T0 + 200] };

        expect(algorithm.step(state, T0 + 1500).state).toEqual({
            hits: [T0 + 1500],
        });
    });

    it('stores one timestamp per unit of cost', () => {
        const algorithm = slidingWindowLog({ limit: 5, windowMs: 1000 });

        expect(algorithm.step(algorithm.init(T0), T0, 3).state).toEqual({
            hits: [T0, T0, T0],
        });
    });

    it('rounds fractional cost up to a whole unit', () => {
        const algorithm = slidingWindowLog({ limit: 5, windowMs: 1000 });

        expect(algorithm.step(algorithm.init(T0), T0, 1.2).state).toEqual({ hits: [T0, T0] });
    });

    it('caps an oversized state inherited from a store at maxEntries', () => {
        const algorithm = slidingWindowLog({ limit: 3, windowMs: 1000, maxEntries: 3 });
        const inherited = { hits: [T0 - 4, T0 - 3, T0 - 2, T0 - 1] };

        const next = algorithm.step(inherited, T0 + 2000);

        expect(next.verdict.ok).toBe(true);
        expect(next.state.hits).toEqual([T0 + 2000]);
    });

    it('refuses a maxEntries below limit, which would silently uncap the limiter', () => {
        expect(() => slidingWindowLog({ limit: 10, windowMs: 1000, maxEntries: 3 })).toThrow(
            TypeError
        );
    });

    it('still enforces limit when maxEntries is set at the limit', () => {
        const algorithm = slidingWindowLog({ limit: 10, windowMs: 1000, maxEntries: 10 });
        let state = algorithm.init(T0);
        let admitted = 0;

        for (let i = 0; i < 100; i++) {
            const next = algorithm.step(state, T0 + i);
            if (next.verdict.ok) admitted++;
            state = next.state;
        }

        expect(admitted).toBe(10);
    });

    it('defaults maxEntries to limit', () => {
        const algorithm = slidingWindowLog({ limit: 2, windowMs: 1000 });
        let state = algorithm.init(T0);

        state = algorithm.step(state, T0).state;
        state = algorithm.step(state, T0 + 1).state;

        expect(state.hits).toHaveLength(2);
        expect(algorithm.step(state, T0 + 2).state).toBe(state);
    });

    it('evaluates an oversized state by its newest maxEntries hits and leaves it untouched on rejection', () => {
        const algorithm = slidingWindowLog({ limit: 3, windowMs: 1000 });
        const inherited = { hits: Array.from({ length: 10 }, (_, i) => T0 - 100 + i * 10) };

        const rejected = algorithm.step(inherited, T0);

        expect(rejected.verdict.ok).toBe(false);
        expect(rejected.state).toBe(inherited);
        expect(rejected.verdict.retryAfterMs).toBe(T0 - 30 + 1000 - T0);
    });

    it('rounds retryAfterMs up to a whole millisecond', () => {
        const algorithm = slidingWindowLog({ limit: 1, windowMs: 1000 });
        const state = algorithm.step(algorithm.init(T0), T0 + 0.25).state;
        const { retryAfterMs } = algorithm.step(state, T0 + 1).verdict;

        expect(retryAfterMs).toBe(1000);
        expect(algorithm.step(state, T0 + 1 + retryAfterMs).verdict.ok).toBe(true);
    });

    it('keeps hits in order when a caller with a lagging clock is admitted', () => {
        const algorithm = slidingWindowLog({ limit: 3, windowMs: 1000 });
        const first = algorithm.step(algorithm.init(T0), T0).state;
        const lagging = algorithm.step(first, T0 - 500).state;

        expect(lagging.hits).toEqual([T0, T0]);
    });
});
