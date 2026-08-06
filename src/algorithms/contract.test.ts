import { describe, expect, it } from 'vitest';

import type { Algorithm } from '../core/types';
import { clone, fill } from '../testUtils';
import { fixedWindow } from './fixedWindow';
import { gcra } from './gcra';
import { leakyBucket } from './leakyBucket';
import { slidingWindowCounter } from './slidingWindowCounter';
import { slidingWindowLog } from './slidingWindowLog';
import { tokenBucket } from './tokenBucket';

const LIMIT = 5;
const PERIOD = 1000;
const T0 = 1_700_000_000_000;

interface Case {
    name: string;
    make: () => Algorithm<unknown>;
    settleMs: number;
}

const cases: Case[] = [
    {
        name: 'gcra',
        make: () => gcra({ limit: LIMIT, periodMs: PERIOD }) as Algorithm<unknown>,
        settleMs: PERIOD,
    },
    {
        name: 'tokenBucket',
        make: () =>
            tokenBucket({
                capacity: LIMIT,
                refillPerPeriod: LIMIT,
                periodMs: PERIOD,
            }) as Algorithm<unknown>,
        settleMs: PERIOD,
    },
    {
        name: 'leakyBucket',
        make: () =>
            leakyBucket({
                capacity: LIMIT,
                leakPerPeriod: LIMIT,
                periodMs: PERIOD,
            }) as Algorithm<unknown>,
        settleMs: PERIOD,
    },
    {
        name: 'slidingWindowCounter',
        make: () => slidingWindowCounter({ limit: LIMIT, windowMs: PERIOD }) as Algorithm<unknown>,
        settleMs: 2 * PERIOD,
    },
    {
        name: 'slidingWindowLog',
        make: () => slidingWindowLog({ limit: LIMIT, windowMs: PERIOD }) as Algorithm<unknown>,
        settleMs: PERIOD,
    },
    {
        name: 'fixedWindow',
        make: () => fixedWindow({ limit: LIMIT, windowMs: PERIOD }) as Algorithm<unknown>,
        settleMs: PERIOD,
    },
];

describe.each(cases)('$name contract', ({ make, settleMs }) => {
    it('admits exactly `limit` units and then rejects', () => {
        const algorithm = make();
        let state = algorithm.init(T0);

        for (let i = 0; i < LIMIT; i++) {
            const next = algorithm.step(state, T0);
            expect(next.verdict.ok).toBe(true);
            expect(next.verdict.remaining).toBe(LIMIT - i - 1);
            expect(next.verdict.retryAfterMs).toBe(0);
            state = next.state;
        }

        const rejected = algorithm.step(state, T0);
        expect(rejected.verdict.ok).toBe(false);
        expect(rejected.verdict.remaining).toBe(0);
        expect(rejected.verdict.retryAfterMs).toBeGreaterThan(0);
    });

    it('leaves the state reference untouched on rejection', () => {
        const algorithm = make();
        const drained = fill(algorithm, T0, LIMIT);
        const snapshot = clone(drained);

        const rejected = algorithm.step(drained, T0);

        expect(rejected.verdict.ok).toBe(false);
        expect(rejected.state).toBe(drained);
        expect(drained).toEqual(snapshot);
    });

    it('replenishes over time', () => {
        const algorithm = make();
        const drained = fill(algorithm, T0, LIMIT);

        const next = algorithm.step(drained, T0 + settleMs);

        expect(next.verdict.ok).toBe(true);
        expect(next.verdict.remaining).toBe(LIMIT - 1);
    });

    it('honours resetAfterMs as the moment it is fully replenished', () => {
        const algorithm = make();
        const drained = fill(algorithm, T0, LIMIT);
        const reset = algorithm.peek(drained, T0).resetAfterMs;

        const next = algorithm.step(drained, T0 + reset);

        expect(next.verdict.ok).toBe(true);
        expect(next.verdict.remaining).toBe(LIMIT - 1);
    });

    it('charges cost > 1 in one call', () => {
        const algorithm = make();
        const state = algorithm.init(T0);

        const first = algorithm.step(state, T0, 3);
        expect(first.verdict.ok).toBe(true);
        expect(first.verdict.remaining).toBe(2);

        const second = algorithm.step(first.state, T0, 3);
        expect(second.verdict.ok).toBe(false);
        expect(second.state).toBe(first.state);
    });

    it('rejects a cost larger than the capacity instead of hanging', () => {
        const algorithm = make();
        const state = algorithm.init(T0);

        const next = algorithm.step(state, T0, LIMIT + 1);

        expect(next.verdict.ok).toBe(false);
        expect(next.state).toBe(state);
        expect(next.verdict.retryAfterMs).toBe(Infinity);
        // Still refused after any amount of waiting.
        expect(algorithm.step(state, T0 + 10 * settleMs, LIMIT + 1).verdict.ok).toBe(false);
    });

    it('admits the request after exactly retryAfterMs', () => {
        const algorithm = make();

        for (const cost of [1, 2, LIMIT]) {
            const drained = fill(algorithm, T0, LIMIT);
            const rejected = algorithm.step(drained, T0, cost);
            expect(rejected.verdict.ok).toBe(false);

            const retry = rejected.verdict.retryAfterMs;
            expect(Number.isFinite(retry)).toBe(true);
            expect(algorithm.step(drained, T0 + retry, cost).verdict.ok).toBe(true);
            expect(algorithm.step(drained, T0 + retry - 1, cost).verdict.ok).toBe(false);
        }
    });

    it('behaves identically after a JSON round-trip', () => {
        const algorithm = make();
        const live = fill(algorithm, T0, 3);
        const revived = clone(live);

        expect(revived).toEqual(live);

        for (const at of [T0, T0 + 100, T0 + PERIOD, T0 + 3 * PERIOD]) {
            expect(algorithm.step(revived, at).verdict).toEqual(algorithm.step(live, at).verdict);
        }
        expect(algorithm.step(revived, T0 + 250, 2).state).toEqual(
            algorithm.step(live, T0 + 250, 2).state
        );
    });

    it('survives zero elapsed time without NaN', () => {
        const algorithm = make();
        const first = algorithm.step(algorithm.init(T0), T0);
        const second = algorithm.step(first.state, T0);

        for (const verdict of [first.verdict, second.verdict]) {
            expect(Number.isNaN(verdict.remaining)).toBe(false);
            expect(Number.isNaN(verdict.retryAfterMs)).toBe(false);
            expect(Number.isNaN(verdict.resetAfterMs)).toBe(false);
        }
    });

    it('keeps remaining a non-negative integer and resetAfterMs non-negative', () => {
        const algorithm = make();
        let state = algorithm.init(T0);

        for (let i = 0; i < 20; i++) {
            const next = algorithm.step(state, T0 + i * 137, i % 3 === 0 ? 2 : 1);
            expect(Number.isInteger(next.verdict.remaining)).toBe(true);
            expect(next.verdict.remaining).toBeGreaterThanOrEqual(0);
            expect(next.verdict.resetAfterMs).toBeGreaterThanOrEqual(0);
            expect(next.verdict.retryAfterMs).toBeGreaterThanOrEqual(0);
            state = next.state;
        }
    });

    it('peek matches step without advancing the state', () => {
        const algorithm = make();
        const state = fill(algorithm, T0, 2);
        const snapshot = clone(state);

        const peeked = algorithm.peek(state, T0 + 10, 2);
        expect(state).toEqual(snapshot);
        expect(peeked).toEqual(algorithm.step(state, T0 + 10, 2).verdict);
        expect(state).toEqual(snapshot);
    });

    it('rejects an invalid cost with a TypeError', () => {
        const algorithm = make();
        const state = algorithm.init(T0);

        for (const cost of [0, -1, NaN, Infinity, -Infinity, '2' as unknown as number]) {
            expect(() => algorithm.step(state, T0, cost)).toThrow(TypeError);
            expect(() => algorithm.peek(state, T0, cost)).toThrow(TypeError);
        }
    });

    it('accepts fractional costs', () => {
        const algorithm = make();
        const next = algorithm.step(algorithm.init(T0), T0, 0.5);
        expect(next.verdict.ok).toBe(true);
        expect(Number.isNaN(next.verdict.remaining)).toBe(false);
    });

    it('keeps every verdict field honest across irregular timing', () => {
        const algorithm = make();
        let seed = 987_654_321;
        const rand = () => {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            return seed / 0x7fffffff;
        };

        for (let trial = 0; trial < 400; trial++) {
            let state = algorithm.init(T0);
            let now = T0;

            for (let call = 0; call < 8; call++) {
                now += Math.floor(rand() * PERIOD * 1.4);
                const cost = 1 + Math.floor(rand() * 3);
                const { state: next, verdict } = algorithm.step(state, now, cost);

                if (!verdict.ok && Number.isFinite(verdict.retryAfterMs)) {
                    expect(algorithm.step(state, now + verdict.retryAfterMs, cost).verdict.ok).toBe(
                        true
                    );
                }

                if (verdict.ok) {
                    const { remaining } = verdict;
                    if (remaining > 0) {
                        expect(algorithm.peek(next, now, remaining).ok).toBe(true);
                    }
                    if (remaining < LIMIT) {
                        expect(algorithm.peek(next, now, remaining + 1).ok).toBe(false);
                    }
                }

                expect(algorithm.peek(next, now + verdict.resetAfterMs, LIMIT).ok).toBe(true);

                state = next;
            }
        }
    });
});
