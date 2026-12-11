// Minimal flat config on top of eslint-config-next (core-web-vitals + typescript).
// Existing code is linted in "warn" mode so `npm run lint` passes today; only defects that break React at runtime are errors.
// Tighten rule by rule (warn -> error) as the warnings are cleaned up.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

export default [
  { ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', 'supabase/**', 'public/**', 'design-mockup/**', 'md-specs/**'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // Grave: breaks React semantics at runtime.
      'react-hooks/rules-of-hooks': 'error',
      // Everything else: visible but non-blocking for the existing code.
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-require-imports': 'warn',
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/ban-ts-comment': 'warn',
      'prefer-const': 'warn',
      '@next/next/no-img-element': 'off', // avatars are signed Supabase URLs / local webp; next/image would need remotePatterns + the optimizer
      'react/no-unescaped-entities': 'warn',
    },
  },
];
