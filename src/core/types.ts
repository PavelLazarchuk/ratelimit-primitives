export interface Verdict {
    ok: boolean;
    remaining: number;
    retryAfterMs: number;
    resetAfterMs: number;
}

export interface Algorithm<S> {
    init(now: number): S;
    step(state: S, now: number, cost?: number): { state: S; verdict: Verdict };
    peek(state: S, now: number, cost?: number): Verdict;
}

export interface Store<S> {
    get(key: string): S | undefined;
    set(key: string, state: S): void;
    delete(key: string): void;
}

export interface Limiter {
    consume(key: string, cost?: number): Verdict;
    peek(key: string, cost?: number): Verdict;
    reset(key: string): void;
}
