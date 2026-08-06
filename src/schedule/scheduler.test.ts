import { describe, expect, it } from 'vitest';

import { gcra } from '../algorithms/gcra';
import { createLimiter } from '../core/createLimiter';
import { scheduler } from './index';

describe('scheduler', () => {
    it('runs immediately while budget is available', async () => {
        const limiter = createLimiter(gcra({ limit: 5, periodMs: 1000 }));
        const run = scheduler(limiter);

        const started = Date.now();
        const results = await Promise.all([run(async () => 1), run(async () => 2)]);

        expect(results).toEqual([1, 2]);
        expect(Date.now() - started).toBeLessThan(50);
    });

    it('waits out the limit instead of rejecting', async () => {
        const limiter = createLimiter(gcra({ limit: 20, periodMs: 1000, burst: 1 }));
        const run = scheduler(limiter);

        const started = Date.now();
        await run(async () => 'a');
        await run(async () => 'b');
        const elapsed = Date.now() - started;

        expect(elapsed).toBeGreaterThanOrEqual(40);
    });

    it('charges every call to the same key', async () => {
        const limiter = createLimiter(gcra({ limit: 1, periodMs: 60_000 }));
        const run = scheduler(limiter, { key: 'outbound' });

        await run(async () => 'first');

        expect(limiter.peek('outbound').ok).toBe(false);
    });

    it('rejects with an AbortError when the signal is already aborted', async () => {
        const limiter = createLimiter(gcra({ limit: 5, periodMs: 1000 }));
        const controller = new AbortController();
        controller.abort();
        const run = scheduler(limiter, { signal: controller.signal });

        await expect(run(async () => 'never')).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('rejects with an AbortError while waiting', async () => {
        const limiter = createLimiter(gcra({ limit: 1, periodMs: 10_000 }));
        const controller = new AbortController();
        const run = scheduler(limiter, { signal: controller.signal });

        await run(async () => 'first');
        const pending = run(async () => 'second');
        setTimeout(() => controller.abort(), 10);

        await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('rejects with a TimeoutError past maxWaitMs', async () => {
        const limiter = createLimiter(gcra({ limit: 1, periodMs: 10_000 }));
        const run = scheduler(limiter, { maxWaitMs: 50 });

        await run(async () => 'first');

        await expect(run(async () => 'second')).rejects.toMatchObject({ name: 'TimeoutError' });
    });

    it('rejects rather than waiting forever when the cost can never fit', async () => {
        const limiter = createLimiter(gcra({ limit: 0.5, periodMs: 1000 }));
        const run = scheduler(limiter);

        await expect(run(async () => 'never')).rejects.toBeInstanceOf(RangeError);
    });

    it('does not consume budget for a task that throws', async () => {
        const limiter = createLimiter(gcra({ limit: 2, periodMs: 60_000 }));
        const run = scheduler(limiter);

        await expect(run(async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');

        expect(limiter.peek('default').remaining).toBe(0);
    });
});
