import type { Algorithm, Verdict } from '../core/types';
import { assertPositive, atLeast, slack, toCost, units } from '../core/validate';

export interface GcraOptions {
    limit: number;
    periodMs: number;
    burst?: number;
}

export interface GcraState {
    tat: number;
}

/**
 * Generic Cell Rate Algorithm — a virtual scheduling limiter, and the one to
 * reach for by default.
 *
 * Its entire state is a single timestamp, so it costs 8 bytes per key in any
 * store, survives serialization exactly, and cannot drift: unlike a token
 * bucket it never accumulates fractional balances, because the balance *is*
 * the distance between `tat` and the clock.
 *
 * It shapes traffic to one unit every `periodMs / limit` while allowing a
 * back-to-back burst of `burst` units.
 */
export function gcra(options: GcraOptions): Algorithm<GcraState> {
    const limit = assertPositive(options.limit, 'limit');
    const periodMs = assertPositive(options.periodMs, 'periodMs');
    const burst = assertPositive(options.burst ?? limit, 'burst');

    const emission = periodMs / limit;
    const tolerance = emission * burst;

    function evaluate(state: GcraState, now: number, cost?: number) {
        const n = toCost(cost);
        const tat = Math.max(state.tat, now);
        const needed = n * emission;
        const available = now - tat + tolerance;
        const tolerated = slack(tat);

        if (available < needed - tolerated) {
            const verdict: Verdict = {
                ok: false,
                remaining: units((available + tolerated) / emission),
                retryAfterMs: atLeast(tolerance, needed)
                    ? Math.ceil(needed - available - tolerated)
                    : Infinity,
                resetAfterMs: tat - now,
            };
            return { state, verdict };
        }

        const verdict: Verdict = {
            ok: true,
            remaining: units((available - needed + tolerated) / emission),
            retryAfterMs: 0,
            resetAfterMs: tat + needed - now,
        };
        return { state: { tat: tat + needed }, verdict };
    }

    return {
        init: now => ({ tat: now }),
        step: evaluate,
        peek: (state, now, cost) => evaluate(state, now, cost).verdict,
    };
}
