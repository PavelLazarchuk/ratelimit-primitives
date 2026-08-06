import type { Store } from './types';
import { assertPositive } from './validate';

export interface MemoryStoreOptions {
    maxKeys?: number;
}

/**
 * An in-process LRU-bounded store. Suitable for a single process; see the
 * atomicity section of the README before sharing state across processes.
 */
export function memoryStore<S>(options: MemoryStoreOptions = {}): Store<S> {
    const maxKeys = assertPositive(options.maxKeys ?? 10_000, 'maxKeys');
    const entries = new Map<string, S>();

    return {
        get(key) {
            const state = entries.get(key);
            if (state === undefined) return undefined;
            entries.delete(key);
            entries.set(key, state);
            return state;
        },
        set(key, state) {
            entries.delete(key);
            entries.set(key, state);
            while (entries.size > maxKeys) {
                const oldest = entries.keys().next();
                if (oldest.done) break;
                entries.delete(oldest.value);
            }
        },
        delete(key) {
            entries.delete(key);
        },
    };
}
