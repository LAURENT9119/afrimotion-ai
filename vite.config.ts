import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Port fixe : utile pour un futur emballage Tauri (devUrl).
  server: { port: 5173, strictPort: true },
  test: { environment: 'node' },
});
