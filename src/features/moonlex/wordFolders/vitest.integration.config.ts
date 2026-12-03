import { defineConfig, mergeConfig } from 'vitest/config';
import base from '../../../../vitest.config';
// Root config intentionally omits MoonLex; do not edit its canonical include list.
export default mergeConfig(base, defineConfig({ test: { include: ['src/features/moonlex/**/*.test.{ts,tsx}', 'src/store/useMoonLexStore.persistence.test.ts'] } }));
