import { describe, expect, it } from 'vitest';

import { gcra } from './gcra';

const T0 = 1_000_000;

describe('gcra', () => {
    it('paces requests one per emission interval', () => {
        const algorithm = gcra({ limit: 10, periodMs: 1000, burst: 1 });
        let state = algorithm.init(T0);

        expect(algorithm.step(state, T0).verdict.ok).toBe(true);
        state = algorithm.step(state, T0).state;

        expect(algorithm.step(state, T0 + 99).verdict.ok).toBe(false);
        expect(algorithm.step(state, T0 + 99).verdict.retryAfterMs).toBe(1);
        expect(algorithm.step(state, T0 + 100).verdict.ok).toBe(true);
    });

    it('allows a burst above the sustained rate and then paces', () => {
        const algorithm = gcra({ limit: 10, periodMs: 1000, burst: 3 });
        let state = algorithm.init(T0);

        for (let i = 0; i < 3; i++) {
            const next = algorithm.step(state, T0);
            expect(next.verdict.ok).toBe(true);
            state = next.state;
        }

        expect(algorithm.step(state, T0).verdict.ok).toBe(false);
        expect(algorithm.step(state, T0 + 100).verdict.ok).toBe(true);
    });

    it('defaults burst to limit', () => {
        const algorithm = gcra({ limit: 4, periodMs: 1000 });
        const explicit = gcra({ limit: 4, periodMs: 1000, burst: 4 });

        expect(algorithm.step(algorithm.init(T0), T0, 4).verdict).toEqual(
            explicit.step(explicit.init(T0), T0, 4).verdict
        );
    });

    it('keeps state to a single number', () => {
        const algorithm = gcra({ limit: 4, periodMs: 1000 });
        const state = algorithm.step(algorithm.init(T0), T0).state;

        expect(Object.keys(state)).toEqual(['tat']);
        expect(JSON.stringify(state).length).toBeLessThan(24);
    });

    it('does not credit idle time beyond the burst allowance', () => {
        const algorithm = gcra({ limit: 5, periodMs: 1000 });
        const state = algorithm.step(algorithm.init(T0), T0).state;

        expect(algorithm.peek(state, T0 + 3_600_000).remaining).toBe(4);
        expect(algorithm.step(state, T0 + 3_600_000, 5).verdict.ok).toBe(true);
        expect(algorithm.step(state, T0 + 3_600_000, 6).verdict.ok).toBe(false);
    });

    it('admits its whole limit one call at a time, whatever the emission rounds to', () => {
        const EPOCH = 1_700_000_000_000;

        for (const limit of [6, 7, 11, 13, 21, 60]) {
            const algorithm = gcra({ limit, periodMs: 1000 });
            let state = algorithm.init(EPOCH);
            let admitted = 0;

            for (let attempt = 0; attempt <= limit; attempt++) {
                const next = algorithm.step(state, EPOCH);
                if (!next.verdict.ok) break;
                state = next.state;
                admitted++;
            }

            expect(admitted).toBe(limit);
        }
    });

    it('reports remaining as the number of units it will really admit', () => {
        const EPOCH = 1_700_000_000_000;

        for (const limit of [6, 7, 11, 13, 21, 60]) {
            const algorithm = gcra({ limit, periodMs: 1000 });
            const first = algorithm.step(algorithm.init(EPOCH), EPOCH);

            expect(first.verdict.remaining).toBe(limit - 1);
            expect(algorithm.peek(first.state, EPOCH, limit - 1).ok).toBe(true);
        }
    });

    it('rejects invalid options at construction', () => {
        expect(() => gcra({ limit: 0, periodMs: 1000 })).toThrow(TypeError);
        expect(() => gcra({ limit: 5, periodMs: -1 })).toThrow(TypeError);
        expect(() => gcra({ limit: 5, periodMs: 1000, burst: NaN })).toThrow(TypeError);
    });

    it('reports retryAfterMs as a whole number when the emission interval is fractional', () => {
        const algorithm = gcra({ limit: 3, periodMs: 1000, burst: 1 });
        const now = 1_700_000_000_000;
        const state = algorithm.step(algorithm.init(now), now).state;
        const { retryAfterMs } = algorithm.step(state, now).verdict;

        expect(retryAfterMs).toBe(334);
        expect(algorithm.step(state, now + retryAfterMs).verdict.ok).toBe(true);
        expect(algorithm.step(state, now + retryAfterMs - 1).verdict.ok).toBe(false);
    });
});
