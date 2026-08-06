import type { Algorithm, Verdict } from '../core/types';

export interface AsyncStore<S> {
    get(key: string): Promise<S | undefined>;
    set(key: string, state: S): Promise<void>;
    delete(key: string): Promise<void>;
}

export interface AsyncLimiterOptions<S> {
    store: AsyncStore<S>;
    now?: () => number;
}

export interface AsyncLimiter {
    consume(key: string, cost?: number): Promise<Verdict>;
    peek(key: string, cost?: number): Promise<Verdict>;
    reset(key: string): Promise<void>;
}

/**
 * The same algorithm layer over a Promise-based store.
 *
 * Note that `consume` is a read-modify-write across an await point: with a store
 * shared by concurrent callers, two overlapping calls can read the same state
 * and both succeed. If that matters, the store must serialize the operation
 * itself — a compare-and-swap loop, a Durable Object's single-threaded
 * execution, or a server-side script. See the atomicity section of the README.
 */
export function createAsyncLimiter<S>(
    algorithm: Algorithm<S>,
    options: AsyncLimiterOptions<S>
): AsyncLimiter {
    const store = options.store;
    const clock = options.now ?? (() => Date.now());

    const load = async (key: string, now: number): Promise<S> =>
        (await store.get(key)) ?? algorithm.init(now);

    return {
        async consume(key, cost) {
            const now = clock();
            const current = await load(key, now);
            const next = algorithm.step(current, now, cost);

            if (next.state !== current) await store.set(key, next.state);

            return next.verdict;
        },
        async peek(key, cost) {
            const now = clock();

            return algorithm.peek(await load(key, now), now, cost);
        },
        async reset(key) {
            await store.delete(key);
        },
    };
}
