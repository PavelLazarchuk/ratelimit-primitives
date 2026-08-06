import type { Algorithm, Verdict } from '../core/types';
import { assertPositive, atLeast, toCost, units } from '../core/validate';

export interface SlidingWindowCounterOptions {
    limit: number;
    windowMs: number;
}

export interface SlidingWindowCounterState {
    start: number;
    prev: number;
    curr: number;
}

/**
 * Two counters and a window start, weighted so the previous window's count
 * fades out linearly: `estimate = prev * overlap + curr`.
 *
 * It removes the boundary amplification of `fixedWindow` at the same state
 * size, at the cost of being an approximation — a burst clustered at one edge
 * of the previous window is spread evenly across it. The error is small and
 * conservative in practice, which makes this the sensible default for inbound
 * limiting when GCRA's per-request pacing is not wanted.
 */
export function slidingWindowCounter(
    options: SlidingWindowCounterOptions
): Algorithm<SlidingWindowCounterState> {
    const limit = assertPositive(options.limit, 'limit');
    const windowMs = assertPositive(options.windowMs, 'windowMs');

    function roll(state: SlidingWindowCounterState, now: number): SlidingWindowCounterState {
        const elapsed = now - state.start;
        if (elapsed < windowMs) return state;
        const windows = Math.floor(elapsed / windowMs);
        return {
            start: state.start + windows * windowMs,
            prev: windows === 1 ? state.curr : 0,
            curr: 0,
        };
    }

    function waitFor(state: SlidingWindowCounterState, pos: number, n: number): number {
        if (!atLeast(limit, n)) return Infinity;
        const headroom = limit - n;

        if (state.curr <= headroom) {
            if (state.prev <= 0) return 0;
            const maxOverlap = (headroom - state.curr) / state.prev;
            return Math.ceil(Math.max(0, windowMs - pos - windowMs * maxOverlap));
        }

        const toRoll = windowMs - pos;
        return Math.ceil(toRoll + Math.max(0, windowMs - (windowMs * headroom) / state.curr));
    }

    function resetIn(state: SlidingWindowCounterState, now: number): number {
        if (state.curr > 0) return state.start + 2 * windowMs - now;
        if (state.prev > 0) return state.start + windowMs - now;
        return 0;
    }

    function evaluate(state: SlidingWindowCounterState, now: number, cost?: number) {
        const n = toCost(cost);
        const current = roll(state, now);
        const pos = Math.min(Math.max(now - current.start, 0), windowMs);
        const estimate = current.prev * ((windowMs - pos) / windowMs) + current.curr;

        if (!atLeast(limit, estimate + n)) {
            const verdict: Verdict = {
                ok: false,
                remaining: units(limit - estimate),
                retryAfterMs: waitFor(current, pos, n),
                resetAfterMs: resetIn(current, now),
            };
            return { state, verdict };
        }

        const next = { start: current.start, prev: current.prev, curr: current.curr + n };
        const verdict: Verdict = {
            ok: true,
            remaining: units(limit - (estimate + n)),
            retryAfterMs: 0,
            resetAfterMs: resetIn(next, now),
        };
        return { state: next, verdict };
    }

    return {
        init: now => ({ start: now, prev: 0, curr: 0 }),
        step: evaluate,
        peek: (state, now, cost) => evaluate(state, now, cost).verdict,
    };
}
