import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import prettier from 'eslint-config-prettier/flat';
import importPlugin from 'eslint-plugin-import';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import typescript from 'typescript-eslint';

const workspaceRoot = path.dirname(fileURLToPath(import.meta.url));

const controlStatements = [
    'if',
    'return',
    'for',
    'while',
    'do',
    'switch',
    'try',
    'throw',
];
const paddingAroundControl = [
    ...controlStatements.flatMap((stmt) => [
        { blankLine: 'always', prev: '*', next: stmt },
        { blankLine: 'always', prev: stmt, next: '*' },
    ]),
];

/** @type {import('eslint').Linter.Config[]} */
export default [
    js.configs.recommended,
    reactHooks.configs.flat['recommended-latest'],
    ...typescript.configs.recommended,
    {
        ...react.configs.flat.recommended,
        ...react.configs.flat['jsx-runtime'], // Required for React 17+
        languageOptions: {
            globals: {
                ...globals.browser,
            },
        },
        rules: {
            'react/react-in-jsx-scope': 'off',
            'react/prop-types': 'off',
            'react/no-unescaped-entities': 'off',
        },
        settings: {
            react: {
                version: 'detect',
            },
        },
    },
    {
        plugins: {
            import: importPlugin,
        },
        settings: {
            'import/resolver': {
                typescript: {
                    alwaysTryTypes: true,
                    project: path.join(workspaceRoot, 'tsconfig.json'),
                },
                node: true,
            },
        },
        rules: {
            '@typescript-eslint/no-explicit-any': 'off',
            '@typescript-eslint/consistent-type-imports': [
                'error',
                {
                    prefer: 'type-imports',
                    fixStyle: 'separate-type-imports',
                },
            ],
            'import/order': [
                'error',
                {
                    groups: [
                        'builtin',
                        'external',
                        'internal',
                        'parent',
                        'sibling',
                        'index',
                    ],
                    alphabetize: {
                        order: 'asc',
                        caseInsensitive: true,
                    },
                },
            ],
            'import/consistent-type-specifier-style': [
                'error',
                'prefer-top-level',
            ],
        },
    },
    {
        plugins: {
            '@stylistic': stylistic,
        },
        rules: {
            '@stylistic/brace-style': [
                'error',
                '1tbs',
                { allowSingleLine: false },
            ],
            '@stylistic/padding-line-between-statements': [
                'error',
                ...paddingAroundControl,
            ],
        },
    },
    {
        ignores: [
            '.claude/**',
            '.ai-reports/**',
            'vendor',
            'third_party/**',
            'node_modules',
            'apps/operations/storage/**',
            'apps/operations/bootstrap/**',
            'apps/operations/public/**',
            'apps/operations/vendor/**',
            'apps/operations/vite.config.ts',
            'apps/operations/resources/js/actions/**',
            'apps/operations/resources/js/components/ui/*',
            'apps/operations/resources/js/routes/**',
            'apps/operations/resources/js/wayfinder/**',
            'resources/js/actions/**',
            'resources/js/components/ui/*',
            'resources/js/routes/**',
            'resources/js/wayfinder/**',
            'apps/tracking/**',
            '.android-sdk/**',
            'android-sdk-runtime/**',
            'dist/**',
            'packages/field-mobile/.expo/**',
            'packages/field-mobile/.expo-export/**',
            'packages/field-mobile/dist/**',
            'tailwind.config.js',
            'vite.config.ts',
            '.agents/**',
            'scratch/**',
            'ui-ux-review/**',
        ],
    },
    {
        files: [
            'scripts/**/*.cjs',
            'packages/field-mobile/**/*.cjs',
            'packages/field-mobile/plugins/**/*.cjs',
            'packages/field-mobile/scripts/**/*.cjs',
            'packages/field-mobile/metro.config.js',
        ],
        languageOptions: {
            globals: {
                ...globals.node,
            },
        },
        rules: {
            '@typescript-eslint/no-require-imports': 'off',
        },
    },
    {
        files: ['packages/field-mobile/e2e/**/*.js'],
        languageOptions: {
            globals: {
                ...globals.jest,
                ...globals.node,
                by: 'readonly',
                device: 'readonly',
                element: 'readonly',
                waitFor: 'readonly',
            },
        },
    },
    prettier, // Turn off all rules that might conflict with Prettier
    {
        plugins: {
            '@stylistic': stylistic,
        },
        rules: {
            curly: ['error', 'all'],
            '@stylistic/brace-style': [
                'error',
                '1tbs',
                { allowSingleLine: false },
            ],
        },
    },
];
