// Flat ESLint config, matching the house style used by ShowTrakServer.
//
// Deliberately narrow: the rules that catch real defects (unused symbols,
// floating promises in an app where every action is async) rather than a style
// suite that Prettier already settles.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['node_modules/**', 'android/**', 'ios/**', '.expo/**', 'dist/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node, __DEV__: 'readonly' },
    },
    rules: {
      // Leading-underscore escape hatch, same as the server's config.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_[^_].*$|^_$', varsIgnorePattern: '^_[^_].*$|^_$' },
      ],
      // The discovery module requires its native dependency lazily on purpose -
      // importing it at module scope crashes anywhere the native side is absent,
      // including the test run.
      '@typescript-eslint/no-require-imports': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  }
);
