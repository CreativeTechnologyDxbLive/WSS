import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Azure serves direct display routes from the domain root; GitHub Pages
  // overrides this with VITE_BASE=./ for its project-path deployment.
  base: process.env.VITE_BASE || './',
});
