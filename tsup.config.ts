import { defineConfig } from 'tsup';

export default defineConfig({
    entry: [
        'src/index.ts',
        'src/algorithms/index.ts',
        'src/async/index.ts',
        'src/schedule/index.ts',
    ],
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    treeshake: true,
});
