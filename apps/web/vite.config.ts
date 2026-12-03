import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// What an edition adds, and what it is called. The core build uses its own
// empty registry and edition.json; a paid edition's build sets these two to
// its own, and no core file changes. See src/extensions/types.ts.
const webExtensions = process.env.RFDECK_WEB_EXTENSIONS
  ? path.resolve(process.env.RFDECK_WEB_EXTENSIONS)
  : path.resolve(__dirname, 'src/extensions/none.ts');
const editionFile = process.env.RFDECK_EDITION_FILE
  ? path.resolve(process.env.RFDECK_EDITION_FILE)
  : path.resolve(__dirname, '../../edition.json');

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@rfdeck/web-extensions': webExtensions,
      '@rfdeck/edition': editionFile,
    },
  },
  server: {
    port: 5173
  }
});
