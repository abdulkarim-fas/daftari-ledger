import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths let the same build run on GitHub Pages project sites.
  base: './',
  test: {
    environment: 'node',
  },
});
