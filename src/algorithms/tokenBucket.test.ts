import { describe, expect, it } from 'vitest';

import { leakyBucket } from './leakyBucket';
import { tokenBucket } from './tokenBucket';

const T0 = 1_000_000;

describe('tokenBucket', () => {
    it('refills continuously rather than in steps', () => {
        const algorithm = tokenBucket({ capacity: 10, refillPerPeriod: 10, periodMs: 1000 });
        const drained = { tokens: 0, updatedAt: T0 };

        expect(algorithm.step(drained, T0 + 500).state.tokens).toBe(4);
        expect(algorithm.step(drained, T0 + 150).state.tokens).toBeCloseTo(0.5, 10);
        expect(algorithm.step(drained, T0 + 99).verdict.ok).toBe(false);
    });

    it('never refills past capacity', () => {
        const algorithm = tokenBucket({ capacity: 3, refillPerPeriod: 10, periodMs: 1000 });
        const drained = { tokens: 0, updatedAt: T0 };

        expect(algorithm.peek(drained, T0 + 60_000).remaining).toBe(2);
        expect(algorithm.step(drained, T0 + 60_000).state).toEqual({
            tokens: 2,
            updatedAt: T0 + 60_000,
        });
    });

    it('ignores a clock that moves backwards instead of draining', () => {
        const algorithm = tokenBucket({ capacity: 5, refillPerPeriod: 5, periodMs: 1000 });
        const state = { tokens: 2, updatedAt: T0 };

        expect(algorithm.peek(state, T0 - 5000).remaining).toBe(1);
        expect(algorithm.step(state, T0 - 5000).state.tokens).toBe(1);
    });

    it('starts full', () => {
        const algorithm = tokenBucket({ capacity: 4, refillPerPeriod: 1, periodMs: 100 });
        expect(algorithm.init(T0)).toEqual({ tokens: 4, updatedAt: T0 });
    });

    it('rejects invalid options at construction', () => {
        expect(() => tokenBucket({ capacity: 0, refillPerPeriod: 1, periodMs: 100 })).toThrow(
            TypeError
        );
        expect(() => tokenBucket({ capacity: 1, refillPerPeriod: 0, periodMs: 100 })).toThrow(
            TypeError
        );
        expect(() => tokenBucket({ capacity: 1, refillPerPeriod: 1, periodMs: Infinity })).toThrow(
            TypeError
        );
    });

    it('gives a lagging caller a retryAfterMs that still holds', () => {
        const algorithm = tokenBucket({ capacity: 10, refillPerPeriod: 10, periodMs: 1000 });
        const T = 1_700_000_000_000;
        const state = { tokens: 0, updatedAt: T };
        const now = T - 500;

        const { ok, retryAfterMs, resetAfterMs } = algorithm.step(state, now).verdict;

        expect(ok).toBe(false);
        expect(retryAfterMs).toBe(600);
        expect(resetAfterMs).toBe(1500);
        expect(algorithm.step(state, now + retryAfterMs - 1).verdict.ok).toBe(false);
        expect(algorithm.step(state, now + retryAfterMs).verdict.ok).toBe(true);
    });

    it('does not count the same refill twice when a caller with a lagging clock writes', () => {
        const algorithm = tokenBucket({ capacity: 10, refillPerPeriod: 10, periodMs: 1000 });
        const T = 1_700_000_000_000;
        const state = { tokens: 1, updatedAt: T };

        const lagging = algorithm.step(state, T - 500);
        expect(lagging.verdict.ok).toBe(true);
        expect(lagging.state.updatedAt).toBe(T);

        expect(algorithm.peek(lagging.state, T + 500).remaining).toBe(4);
    });
});

describe('leakyBucket', () => {
    it('is the same algorithm as tokenBucket with inverted naming', () => {
        const leaky = leakyBucket({ capacity: 5, leakPerPeriod: 5, periodMs: 1000 });
        const bucket = tokenBucket({ capacity: 5, refillPerPeriod: 5, periodMs: 1000 });

        let leakyState = leaky.init(T0);
        let bucketState = bucket.init(T0);

        for (const [now, cost] of [
            [T0, 2],
            [T0 + 100, 3],
            [T0 + 120, 1],
            [T0 + 900, 4],
        ] as const) {
            const a = leaky.step(leakyState, now, cost);
            const b = bucket.step(bucketState, now, cost);
            expect(a.verdict).toEqual(b.verdict);
            expect(a.state).toEqual(b.state);
            leakyState = a.state;
            bucketState = b.state;
        }
    });

    it('admits the retry after exactly retryAfterMs even when the balance is a repeating float', () => {
        const algorithm = tokenBucket({ capacity: 5, refillPerPeriod: 5, periodMs: 1000 });
        const state = { tokens: 0.48999999999999977, updatedAt: 1_700_000_004_915 };
        const now = 1_700_000_004_926;

        const { retryAfterMs, ok } = algorithm.step(state, now, 2).verdict;

        expect(ok).toBe(false);
        expect(algorithm.step(state, now + retryAfterMs, 2).verdict.ok).toBe(true);
    });

    it('is fully replenished after resetAfterMs', () => {
        const algorithm = tokenBucket({ capacity: 2, refillPerPeriod: 2, periodMs: 333 });
        const state = { tokens: 0.42042042042042027, updatedAt: 1_700_000_000_903 };
        const now = 1_700_000_000_903;

        const { resetAfterMs } = algorithm.peek(state, now, 1);

        expect(algorithm.peek(state, now + resetAfterMs, 2).ok).toBe(true);
    });
});
