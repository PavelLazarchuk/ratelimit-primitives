import type { Algorithm, Verdict } from './core/types';

export function clone<S>(state: S): S {
    return JSON.parse(JSON.stringify(state)) as S;
}

export function run<S>(
    algorithm: Algorithm<S>,
    start: number,
    calls: Array<[now: number, cost?: number]>
): { state: S; verdicts: Verdict[] } {
    let state = algorithm.init(start);
    const verdicts: Verdict[] = [];
    for (const [now, cost] of calls) {
        const next = algorithm.step(state, now, cost);
        state = next.state;
        verdicts.push(next.verdict);
    }
    return { state, verdicts };
}

export function fill<S>(algorithm: Algorithm<S>, now: number, times: number): S {
    let state = algorithm.init(now);
    for (let i = 0; i < times; i++) state = algorithm.step(state, now).state;
    return state;
}
