import { describe, expect, it } from 'vitest';

import { fixedWindow } from './fixedWindow';

const T0 = 1_000_000;

describe('fixedWindow', () => {
    it('resets the counter at the window boundary', () => {
        const algorithm = fixedWindow({ limit: 2, windowMs: 1000 });
        let state = algorithm.init(T0);

        state = algorithm.step(state, T0).state;
        state = algorithm.step(state, T0 + 500).state;

        expect(algorithm.step(state, T0 + 999).verdict.ok).toBe(false);
        expect(algorithm.step(state, T0 + 1000).verdict.ok).toBe(true);
    });

    it('lets 2x limit through across a boundary — the documented flaw', () => {
        const algorithm = fixedWindow({ limit: 3, windowMs: 1000 });
        let state = algorithm.init(T0);
        let admitted = 0;

        for (const now of [T0 + 999, T0 + 999, T0 + 999, T0 + 1000, T0 + 1000, T0 + 1000]) {
            const next = algorithm.step(state, now);
            if (next.verdict.ok) admitted++;
            state = next.state;
        }

        expect(admitted).toBe(6);
    });

    it('keeps windows aligned to the first request after a long idle gap', () => {
        const algorithm = fixedWindow({ limit: 1, windowMs: 1000 });
        const state = algorithm.step(algorithm.init(T0), T0).state;

        const next = algorithm.step(state, T0 + 5500);

        expect(next.verdict.ok).toBe(true);
        expect(next.state).toEqual({ start: T0 + 5000, count: 1 });
    });
});
