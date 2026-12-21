import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // The deployed site is a static client application. Supabase remains its backend.
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
