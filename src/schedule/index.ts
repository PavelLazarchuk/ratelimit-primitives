import type { Limiter } from '../core/types';

export interface SchedulerOptions {
    key?: string;
    signal?: AbortSignal;
    maxWaitMs?: number;
}

const abort = () => new DOMException('This operation was aborted', 'AbortError');

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(abort());
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        function onAbort() {
            clearTimeout(timer);
            reject(abort());
        }
        signal?.addEventListener('abort', onAbort, { once: true });
    });
}

/**
 * Wraps a limiter into a gate that waits instead of rejecting — the shape you
 * want when limiting your own outbound calls to a third-party API.
 *
 * This is the only module in the package that touches `setTimeout`.
 */
export function scheduler(limiter: Limiter, options: SchedulerOptions = {}) {
    const key = options.key ?? 'default';
    const maxWaitMs = options.maxWaitMs ?? Infinity;

    return async <T>(fn: () => Promise<T>): Promise<T> => {
        let waited = 0;
        for (;;) {
            if (options.signal?.aborted) throw abort();
            const verdict = limiter.consume(key);
            if (verdict.ok) return fn();

            if (!Number.isFinite(verdict.retryAfterMs)) {
                throw new RangeError(
                    'ratelimit-primitives: request exceeds the limiter capacity and can never be admitted'
                );
            }
            waited += verdict.retryAfterMs;
            if (waited > maxWaitMs) {
                throw new DOMException(
                    `ratelimit-primitives: scheduler would wait ${waited}ms, over maxWaitMs ${maxWaitMs}`,
                    'TimeoutError'
                );
            }
            await sleep(verdict.retryAfterMs, options.signal);
        }
    };
}
