import type { Algorithm, Verdict } from '../core/types';
import { assertPositive, atLeast, toCost, units } from '../core/validate';

export interface FixedWindowOptions {
    limit: number;
    windowMs: number;
}

export interface FixedWindowState {
    start: number;
    count: number;
}

/**
 * Counts requests in discrete windows and resets the counter at each boundary.
 *
 * Known flaw — boundary amplification: `limit` requests at the very end of one
 * window and `limit` more immediately after the boundary means 2× `limit`
 * passes within a span shorter than one window. This is included because it is
 * the baseline people ask for by name, not because it is a good choice.
 * `slidingWindowCounter` fixes exactly this for the same state size.
 */
export function fixedWindow(options: FixedWindowOptions): Algorithm<FixedWindowState> {
    const limit = assertPositive(options.limit, 'limit');
    const windowMs = assertPositive(options.windowMs, 'windowMs');

    function roll(state: FixedWindowState, now: number): FixedWindowState {
        const elapsed = now - state.start;
        if (elapsed < windowMs) return state;
        return { start: state.start + Math.floor(elapsed / windowMs) * windowMs, count: 0 };
    }

    function evaluate(state: FixedWindowState, now: number, cost?: number) {
        const n = toCost(cost);
        const current = roll(state, now);
        const endsAt = current.start + windowMs - now;

        if (!atLeast(limit, current.count + n)) {
            const verdict: Verdict = {
                ok: false,
                remaining: units(limit - current.count),
                retryAfterMs: atLeast(limit, n) ? Math.ceil(endsAt) : Infinity,
                resetAfterMs: current.count > 0 ? endsAt : 0,
            };
            return { state, verdict };
        }

        const count = current.count + n;
        const verdict: Verdict = {
            ok: true,
            remaining: units(limit - count),
            retryAfterMs: 0,
            resetAfterMs: endsAt,
        };
        return { state: { start: current.start, count }, verdict };
    }

    return {
        init: now => ({ start: now, count: 0 }),
        step: evaluate,
        peek: (state, now, cost) => evaluate(state, now, cost).verdict,
    };
}
