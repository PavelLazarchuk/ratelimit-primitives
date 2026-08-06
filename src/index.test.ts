import { describe, expect, it } from 'vitest';

import * as root from './index';
import * as algorithms from './algorithms/index';

const factories = [
    'gcra',
    'tokenBucket',
    'leakyBucket',
    'slidingWindowCounter',
    'slidingWindowLog',
    'fixedWindow',
];

describe('public surface', () => {
    it('exposes every algorithm from ./algorithms', () => {
        expect(Object.keys(algorithms).sort()).toEqual([...factories].sort());
    });

    it('re-exports the algorithms plus the limiter layer from the root', () => {
        expect(Object.keys(root).sort()).toEqual(
            [...factories, 'createLimiter', 'memoryStore'].sort()
        );
    });

    it('composes an algorithm, a store and a limiter', () => {
        const limiter = root.createLimiter(root.gcra({ limit: 1, periodMs: 1000 }), {
            store: root.memoryStore(),
            now: () => 1_000_000,
        });

        expect(limiter.consume('k').ok).toBe(true);
        expect(limiter.consume('k')).toEqual({
            ok: false,
            remaining: 0,
            retryAfterMs: 1000,
            resetAfterMs: 1000,
        });
    });
});
