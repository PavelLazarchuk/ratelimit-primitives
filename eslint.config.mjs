import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
    { ignores: ['dist/', 'coverage/', 'node_modules/'] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ['src/algorithms/**/*.ts', 'src/core/**/*.ts'],
        ignores: ['**/*.test.ts'],
        rules: {
            'no-restricted-globals': [
                'error',
                { name: 'setTimeout', message: 'Timers belong in src/schedule only.' },
                { name: 'setInterval', message: 'Timers belong in src/schedule only.' },
            ],
            'no-restricted-imports': ['error', { patterns: ['node:*'] }],
        },
    },
    {
        files: ['src/algorithms/**/*.ts'],
        ignores: ['**/*.test.ts'],
        rules: {
            'no-restricted-properties': [
                'error',
                { object: 'Date', property: 'now', message: 'Algorithms never read a clock.' },
            ],
        },
    },
    {
        files: ['**/*.test.ts'],
        rules: {
            '@typescript-eslint/no-explicit-any': 'off',
            '@typescript-eslint/no-non-null-assertion': 'off',
        },
    },
    {
        files: ['scripts/**/*.mjs'],
        languageOptions: {
            globals: {
                console: 'readonly',
                process: 'readonly',
                URL: 'readonly',
            },
        },
    },
    prettier
);
