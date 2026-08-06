export function assertPositive(value: number, name: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw new TypeError(
            `ratelimit-primitives: ${name} must be a finite number greater than 0, received ${String(value)}`
        );
    }
    return value;
}

export function toCost(cost: number | undefined): number {
    return cost === undefined ? 1 : assertPositive(cost, 'cost');
}

/**
 * Comparison slack, as a fraction of the largest operand.
 *
 * Every algorithm rebuilds its balance from subtractions of epoch-scale
 * millisecond timestamps — around 1.7e12, where a single ulp is ~2.4e-4 ms — so
 * a quantity that is mathematically an exact integer routinely lands an ulp
 * below it. Ignoring that breaks two documented guarantees: waiting exactly
 * `retryAfterMs` gets refused a second time, and `remaining` reports one unit
 * fewer than the limiter will actually admit.
 *
 * 32 ulps is dozens of times the observed error while remaining physically
 * meaningless: against an epoch millisecond timestamp it is ~12 microseconds,
 * far below the one-millisecond resolution any real clock reports.
 */
const SLACK = 32 * Number.EPSILON;

export function slack(...values: number[]): number {
    let magnitude = 1;
    for (const value of values) magnitude = Math.max(magnitude, Math.abs(value));
    return magnitude * SLACK;
}

export function atLeast(a: number, b: number): boolean {
    return a - b >= -slack(a, b);
}

export function units(value: number): number {
    return Math.max(0, Math.floor(value + slack(value)));
}
