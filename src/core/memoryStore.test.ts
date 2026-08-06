import { describe, expect, it } from 'vitest';

import { memoryStore } from './memoryStore';

describe('memoryStore', () => {
    it('round-trips values and deletes them', () => {
        const store = memoryStore<number>();

        expect(store.get('a')).toBeUndefined();
        store.set('a', 1);
        expect(store.get('a')).toBe(1);
        store.delete('a');
        expect(store.get('a')).toBeUndefined();
    });

    it('evicts the least recently used key past maxKeys', () => {
        const store = memoryStore<number>({ maxKeys: 3 });

        store.set('a', 1);
        store.set('b', 2);
        store.set('c', 3);
        store.get('a');
        store.set('d', 4);

        expect(store.get('b')).toBeUndefined();
        expect(store.get('a')).toBe(1);
        expect(store.get('c')).toBe(3);
        expect(store.get('d')).toBe(4);
    });

    it('counts a rewritten key as recently used without growing', () => {
        const store = memoryStore<number>({ maxKeys: 2 });

        store.set('a', 1);
        store.set('b', 2);
        store.set('a', 11);
        store.set('c', 3);

        expect(store.get('b')).toBeUndefined();
        expect(store.get('a')).toBe(11);
        expect(store.get('c')).toBe(3);
    });

    it('rejects an invalid maxKeys', () => {
        expect(() => memoryStore({ maxKeys: 0 })).toThrow(TypeError);
        expect(() => memoryStore({ maxKeys: -5 })).toThrow(TypeError);
    });
});
