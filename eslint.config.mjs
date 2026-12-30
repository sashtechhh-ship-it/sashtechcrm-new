import { FlatCompat } from '@eslint/eslintrc';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });
export default [
  { ignores: ['node_modules/**', '.next/**', '.next-verify/**', 'out/**', 'build/**'] },
  ...compat.extends('next/core-web-vitals'),
];
