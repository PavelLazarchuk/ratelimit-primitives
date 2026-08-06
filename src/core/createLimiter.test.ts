import { describe, expect, it } from 'vitest';

import { gcra } from '../algorithms/gcra';
import type { Store } from './types';
import { createLimiter } from './createLimiter';
import { memoryStore } from './memoryStore';

const T0 = 1_000_000;

function clockFrom(start: number) {
    let now = start;
    return {
        now: () => now,
        advance(ms: number) {
            now += ms;
        },
    };
}

describe('createLimiter', () => {
    it('tracks each key independently', () => {
        const clock = clockFrom(T0);
        const limiter = createLimiter(gcra({ limit: 2, periodMs: 1000 }), { now: clock.now });

        expect(limiter.consume('a').ok).toBe(true);
        expect(limiter.consume('a').ok).toBe(true);
        expect(limiter.consume('a').ok).toBe(false);
        expect(limiter.consume('b').ok).toBe(true);
    });

    it('does not write to the store for a rejected consume', () => {
        const clock = clockFrom(T0);
        const inner = memoryStore<unknown>();
        const writes: string[] = [];
        const store: Store<unknown> = {
            get: key => inner.get(key),
            set: (key, state) => {
                writes.push(key);
                inner.set(key, state);
            },
            delete: key => inner.delete(key),
        };
        const limiter = createLimiter(gcra({ limit: 1, periodMs: 60_000 }), {
            store,
            now: clock.now,
        });

        expect(limiter.consume('a').ok).toBe(true);
        expect(limiter.consume('a').ok).toBe(false);
        expect(limiter.consume('a').ok).toBe(false);

        expect(writes).toEqual(['a']);
    });

    it('reads the clock once per call and replenishes with it', () => {
        const clock = clockFrom(T0);
        const limiter = createLimiter(gcra({ limit: 2, periodMs: 1000 }), { now: clock.now });

        limiter.consume('a');
        limiter.consume('a');
        expect(limiter.consume('a').ok).toBe(false);

        clock.advance(500);
        expect(limiter.consume('a').ok).toBe(true);
    });

    it('does not advance state on peek', () => {
        const clock = clockFrom(T0);
        const limiter = createLimiter(gcra({ limit: 2, periodMs: 1000 }), { now: clock.now });

        expect(limiter.peek('a').remaining).toBe(1);
        expect(limiter.peek('a').remaining).toBe(1);
        expect(limiter.consume('a').remaining).toBe(1);
        expect(limiter.peek('a').remaining).toBe(0);
    });

    it('forgets a key on reset', () => {
        const clock = clockFrom(T0);
        const limiter = createLimiter(gcra({ limit: 1, periodMs: 1000 }), { now: clock.now });

        expect(limiter.consume('a').ok).toBe(true);
        expect(limiter.consume('a').ok).toBe(false);

        limiter.reset('a');
        expect(limiter.consume('a').ok).toBe(true);
    });

    it('persists and restores state through a custom store', () => {
        const clock = clockFrom(T0);
        const saved = new Map<string, unknown>();
        const store: Store<{ tat: number }> = {
            get: key => JSON.parse((saved.get(key) as string) ?? 'null') ?? undefined,
            set: (key, state) => void saved.set(key, JSON.stringify(state)),
            delete: key => void saved.delete(key),
        };

        const algorithm = gcra({ limit: 2, periodMs: 1000 });
        const first = createLimiter(algorithm, { store, now: clock.now });
        first.consume('user:1');
        first.consume('user:1');

        const second = createLimiter(algorithm, { store, now: clock.now });
        expect(second.consume('user:1').ok).toBe(false);

        clock.advance(1000);
        expect(second.consume('user:1').ok).toBe(true);
    });

    it('defaults to Date.now', () => {
        const limiter = createLimiter(gcra({ limit: 1, periodMs: 60_000 }));

        expect(limiter.consume('a').ok).toBe(true);
        expect(limiter.consume('a').ok).toBe(false);
        expect(limiter.consume('a').retryAfterMs).toBeGreaterThan(0);
    });

    it('defaults to a memory store', () => {
        const limiter = createLimiter(gcra({ limit: 1, periodMs: 60_000 }), {
            store: memoryStore(),
        });

        expect(limiter.consume('a').ok).toBe(true);
        expect(limiter.consume('a').ok).toBe(false);
    });
});
