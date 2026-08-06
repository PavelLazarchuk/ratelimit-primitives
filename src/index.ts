export type { Algorithm, Limiter, Store, Verdict } from './core/types';

export { createLimiter } from './core/createLimiter';
export type { LimiterOptions } from './core/createLimiter';

export { memoryStore } from './core/memoryStore';
export type { MemoryStoreOptions } from './core/memoryStore';

export * from './algorithms';
