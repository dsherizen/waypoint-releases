import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'node_modules/**',
      'apps/*/dist/**',
      'apps/*/src-tauri/target/**',
      'apps/*/src-tauri/gen/**',
    ],
  },

  // Plain JS tooling files: no type-aware linting.
  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  // Application and test sources.
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommendedTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        projectService: {
          allowDefaultProject: ['*.js'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',

      // Privacy rule from docs/PRIVACY_AND_SAFETY.md: user content must never
      // reach the console. All diagnostics go through src/platform/logger.ts.
      'no-console': 'error',

      eqeqeq: ['error', 'always'],
      'no-implicit-coercion': 'error',
      'prefer-const': 'error',
      'object-shorthand': ['error', 'properties'],

      // `T[]` for simple element types, `Array<T>` when the element type is an
      // inline object or union, which reads better than a trailing `[]`.
      '@typescript-eslint/array-type': ['error', { default: 'array-simple' }],

      // Bracket access on an index signature is deliberate: combined with
      // `noUncheckedIndexedAccess` it types unvalidated external input as
      // possibly-absent, which is exactly what the seed and backup validators
      // rely on. Dot notation there would quietly assert the key exists.
      '@typescript-eslint/dot-notation': ['error', { allowIndexSignaturePropertyAccess: true }],

      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true, allowBoolean: false, allowNullish: false },
      ],
    },
  },

  // React component files may only export components (keeps HMR reliable).
  {
    files: [
      'src/ui/**/*.tsx',
      'src/app/**/*.tsx',
      'packages/shared/src/ui/**/*.tsx',
      'apps/*/src/ui/**/*.tsx',
    ],
    rules: {
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },

  /*
   * The shared package is the bottom of the dependency graph: it may not import
   * the product package or the application.
   */
  {
    files: ['packages/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              // Any reach into an application's `src/`, at any depth. Listing the
              // layers individually would have missed `src/domain`, which is
              // precisely where the tempting import lives.
              group: ['**/src/**', '@shared/*', '@checklist/*'],
              message:
                'packages/shared may not import from an application or a product package. It knows about no product.',
            },
          ],
        },
      ],
    },
  },

  /*
   * The checklist package may not import the application that composes it.
   * `@shared` is its only way down.
   */
  {
    files: ['packages/checklist/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/src/**', '@checklist/*'],
              message:
                'packages/checklist may import @shared and its own files only, never the application.',
            },
          ],
        },
      ],
    },
  },

  // Tests may assert on non-null values and use test-only helpers freely.
  {
    files: [
      'src/**/*.test.ts',
      'src/**/*.test.tsx',
      'src/test/**/*.ts',
      'packages/**/*.test.ts',
      'packages/**/*.test.tsx',
      'apps/*/src/**/*.test.ts',
      'apps/*/src/**/*.test.tsx',
    ],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
    },
  },

  prettier,
);
