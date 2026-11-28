import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { photographicTryOn } from './scripts/tryOnServer';
export default defineConfig({
  plugins: [react(), photographicTryOn()],
  // The try-on middleware handles its own preflight requests for the published app.
  server: { cors: false, watch: { ignored: ['**/.tryon/**'] } },
  worker: { format: 'es' },
  // The photo worker loads lazily. Discover its dependencies before the first photo to avoid
  // a Vite reload while the photo is being processed.
  optimizeDeps: {
    include: [
      '@tensorflow-models/pose-detection',
      '@tensorflow/tfjs-core',
      '@tensorflow/tfjs-backend-wasm',
      'image-size',
      '@keeratita/heic-converter',
    ],
  },
});
