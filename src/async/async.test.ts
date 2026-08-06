import { describe, expect, it, vi } from 'vitest';

import { gcra } from '../algorithms/gcra';
import type { GcraState } from '../algorithms/gcra';
import type { AsyncStore } from './index';
import { createAsyncLimiter } from './index';

const T0 = 1_000_000;

function jsonStore<S>(): AsyncStore<S> & { raw: Map<string, string> } {
    const raw = new Map<string, string>();
    return {
        raw,
        async get(key) {
            const value = raw.get(key);
            return value === undefined ? undefined : (JSON.parse(value) as S);
        },
        async set(key, state) {
            raw.set(key, JSON.stringify(state));
        },
        async delete(key) {
            raw.delete(key);
        },
    };
}

describe('createAsyncLimiter', () => {
    it('does not write to the store for a rejected consume', async () => {
        const store = jsonStore<GcraState>();
        const set = vi.spyOn(store, 'set');
        const limiter = createAsyncLimiter(gcra({ limit: 1, periodMs: 60_000 }), {
            store,
            now: () => T0,
        });

        expect((await limiter.consume('a')).ok).toBe(true);
        expect((await limiter.consume('a')).ok).toBe(false);
        expect((await limiter.consume('a')).ok).toBe(false);

        expect(set).toHaveBeenCalledTimes(1);
    });

    it('consumes, peeks and resets through an async store', async () => {
        let now = T0;
        const store = jsonStore<GcraState>();
        const limiter = createAsyncLimiter(gcra({ limit: 2, periodMs: 1000 }), {
            store,
            now: () => now,
        });

        expect((await limiter.consume('a')).ok).toBe(true);
        expect((await limiter.peek('a')).remaining).toBe(0);
        expect((await limiter.consume('a')).ok).toBe(true);
        expect((await limiter.consume('a')).ok).toBe(false);

        now += 500;
        expect((await limiter.consume('a')).ok).toBe(true);

        await limiter.reset('a');
        expect(store.raw.has('a')).toBe(false);
    });

    it('only writes serializable state', async () => {
        const store = jsonStore<GcraState>();
        const limiter = createAsyncLimiter(gcra({ limit: 5, periodMs: 1000 }), {
            store,
            now: () => T0,
        });

        await limiter.consume('a', 2);

        expect(store.raw.get('a')).toBe(JSON.stringify({ tat: T0 + 400 }));
    });

    it('does not write on peek', async () => {
        const store = jsonStore<GcraState>();
        const set = vi.spyOn(store, 'set');
        const limiter = createAsyncLimiter(gcra({ limit: 5, periodMs: 1000 }), {
            store,
            now: () => T0,
        });

        await limiter.peek('a');

        expect(set).not.toHaveBeenCalled();
    });

    it('interleaves concurrent calls — the documented read-modify-write race', async () => {
        const store = jsonStore<GcraState>();
        const limiter = createAsyncLimiter(gcra({ limit: 1, periodMs: 1000 }), {
            store,
            now: () => T0,
        });

        const verdicts = await Promise.all([limiter.consume('a'), limiter.consume('a')]);

        expect(verdicts.every(verdict => verdict.ok)).toBe(true);
        expect((await limiter.consume('a')).ok).toBe(false);
    });
});
