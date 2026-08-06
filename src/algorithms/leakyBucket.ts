import type { Algorithm } from '../core/types';
import { tokenBucket } from './tokenBucket';
import type { TokenBucketState } from './tokenBucket';

export interface LeakyBucketOptions {
    capacity: number;
    leakPerPeriod: number;
    periodMs: number;
}

export type LeakyBucketState = TokenBucketState;

/**
 * Leaky bucket as a meter.
 *
 * This is an alias of `tokenBucket` with inverted parameter naming: measuring
 * how full a leaking bucket is, and counting the tokens left in a refilling
 * one, are the same arithmetic seen from opposite ends. The alias exists for
 * familiarity, not because it is a distinct algorithm — the drift caveat on
 * `tokenBucket` applies here unchanged.
 *
 * The queueing variant (leaky bucket as a *shaper*, which delays rather than
 * rejects) is deliberately not implemented; that needs a queue and timers, so
 * use `scheduler` from `ratelimit-primitives/schedule` instead.
 */
export function leakyBucket(options: LeakyBucketOptions): Algorithm<LeakyBucketState> {
    return tokenBucket({
        capacity: options.capacity,
        refillPerPeriod: options.leakPerPeriod,
        periodMs: options.periodMs,
    });
}
