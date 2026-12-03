import { defineConfig } from 'vitest/config';
import { scriptBuildId } from './scripts/script-build.mjs';

export default defineConfig({
  define: {
    __SCRIPT_BUILD__: JSON.stringify(scriptBuildId()),
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
