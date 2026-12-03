import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Porta fixa: o script scripts/abrir-tela.mjs abre /solicitacao quando API e Vite estiverem prontos.
    strictPort: true,
    proxy: { '/api': 'http://localhost:3010' }
  },
  build: { outDir: 'dist' }
});
