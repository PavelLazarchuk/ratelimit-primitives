import { describe, expect, it } from 'vitest';

import { slidingWindowCounter } from './slidingWindowCounter';

const T0 = 1_000_000;

describe('slidingWindowCounter', () => {
    it('weights the previous window by its remaining overlap', () => {
        const algorithm = slidingWindowCounter({ limit: 10, windowMs: 1000 });
        const state = { start: T0, prev: 10, curr: 0 };

        expect(algorithm.peek(state, T0 + 500).remaining).toBe(4);
        expect(algorithm.peek(state, T0 + 900).remaining).toBe(8);
    });

    it('does not let 2x limit through across a boundary', () => {
        const algorithm = slidingWindowCounter({ limit: 3, windowMs: 1000 });
        let state = algorithm.init(T0);
        let admitted = 0;

        for (const now of [T0 + 999, T0 + 999, T0 + 999, T0 + 1000, T0 + 1000, T0 + 1000]) {
            const next = algorithm.step(state, now);
            if (next.verdict.ok) admitted++;
            state = next.state;
        }

        expect(admitted).toBe(3);
    });

    it('rolls one window into prev and clears both after two idle windows', () => {
        const algorithm = slidingWindowCounter({ limit: 5, windowMs: 1000 });
        const state = { start: T0, prev: 0, curr: 4 };

        expect(algorithm.step(state, T0 + 1000).state).toEqual({
            start: T0 + 1000,
            prev: 4,
            curr: 1,
        });
        expect(algorithm.step(state, T0 + 2500).state).toEqual({
            start: T0 + 2000,
            prev: 0,
            curr: 1,
        });
    });

    it('reports the moment the estimate drops below the limit', () => {
        const algorithm = slidingWindowCounter({ limit: 10, windowMs: 1000 });
        const state = { start: T0, prev: 10, curr: 5 };

        const rejected = algorithm.step(state, T0 + 100);
        expect(rejected.verdict.ok).toBe(false);

        const at = T0 + 100 + rejected.verdict.retryAfterMs;
        expect(algorithm.step(state, at).verdict.ok).toBe(true);
    });
});
