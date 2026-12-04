import type { Algorithm, Verdict } from '../core/types';
import { assertPositive, atLeast, toCost, units } from '../core/validate';

export interface TokenBucketOptions {
    capacity: number;
    refillPerPeriod: number;
    periodMs: number;
}

export interface TokenBucketState {
    tokens: number;
    updatedAt: number;
}

/**
 * Classic token bucket. Tokens refill continuously from elapsed time — there is
 * no drip interval and no timer.
 *
 * Caveat worth knowing before choosing it: the balance is a float that is
 * rewritten on every call. Under sustained high-frequency use the repeated
 * `tokens + elapsed * rate` rounding accumulates a small drift, and short
 * elapsed windows lose precision. `gcra` has the same shaping behaviour without
 * the drift, because it stores an integer-millisecond timestamp instead of a
 * balance. Prefer `gcra` for anything long-running.
 */
export function tokenBucket(options: TokenBucketOptions): Algorithm<TokenBucketState> {
    const capacity = assertPositive(options.capacity, 'capacity');
    const refillPerPeriod = assertPositive(options.refillPerPeriod, 'refillPerPeriod');
    const periodMs = assertPositive(options.periodMs, 'periodMs');

    const rate = refillPerPeriod / periodMs;
    const fillMs = (tokens: number) => Math.ceil(Math.max(0, capacity - tokens) / rate);

    function evaluate(state: TokenBucketState, now: number, cost?: number) {
        const n = toCost(cost);
        const lag = Math.max(0, state.updatedAt - now);
        const elapsed = Math.max(0, now - state.updatedAt);
        const available = Math.min(capacity, state.tokens + elapsed * rate);

        if (!atLeast(available, n)) {
            const verdict: Verdict = {
                ok: false,
                remaining: units(available),
                retryAfterMs: atLeast(capacity, n)
                    ? Math.ceil(lag + (n - available) / rate)
                    : Infinity,
                resetAfterMs: lag + fillMs(available),
            };
            return { state, verdict };
        }

        const left = available - n;
        const verdict: Verdict = {
            ok: true,
            remaining: units(left),
            retryAfterMs: 0,
            resetAfterMs: lag + fillMs(left),
        };
        return { state: { tokens: left, updatedAt: Math.max(state.updatedAt, now) }, verdict };
    }

    return {
        init: now => ({ tokens: capacity, updatedAt: now }),
        step: evaluate,
        peek: (state, now, cost) => evaluate(state, now, cost).verdict,
    };
}
