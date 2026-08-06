import type { Algorithm, Limiter, Store } from './types';
import { memoryStore } from './memoryStore';

export interface LimiterOptions<S> {
    store?: Store<S>;
    now?: () => number;
}

/**
 * Binds an algorithm to a store and a clock. Fully synchronous by design; use
 * `createAsyncLimiter` from `ratelimit-primitives/async` for Promise-based stores.
 */
export function createLimiter<S>(
    algorithm: Algorithm<S>,
    options: LimiterOptions<S> = {}
): Limiter {
    const store = options.store ?? memoryStore<S>();
    const clock = options.now ?? (() => Date.now());

    const load = (key: string, now: number): S => store.get(key) ?? algorithm.init(now);

    return {
        consume(key, cost) {
            const now = clock();
            const current = load(key, now);
            const next = algorithm.step(current, now, cost);

            if (next.state !== current) store.set(key, next.state);

            return next.verdict;
        },
        peek(key, cost) {
            const now = clock();
            return algorithm.peek(load(key, now), now, cost);
        },
        reset(key) {
            store.delete(key);
        },
    };
}
