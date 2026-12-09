import { defineConfig } from 'vite';
import { devvit } from '@devvit/start/vite';

// The existing public/ directory contains source modules shared with the server,
// rather than files to copy verbatim. Let Vite process those imports.
const license = { fileName: 'third-party-notices.md' };

export default defineConfig({
  publicDir: false,
  plugins: [devvit({
    client: { build: { license } },
    server: { build: { license } },
  })],
});
