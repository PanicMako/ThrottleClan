import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { handleYtAudio } from './server/ytaudio';

const CSP =
  "default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; " +
  "connect-src 'self' ws: wss: http: https: capacitor: ; media-src 'self' blob: mediastream: https: http:; font-src 'self' data:; " +
  "worker-src 'self' blob:; child-src 'self' blob:; frame-src https://www.youtube.com https://www.youtube-nocookie.com";

const YTM = {
  target: 'https://music.youtube.com',
  changeOrigin: true,
  rewrite: (p: string) => p.replace(/^\/ytm/, ''),
  headers: { origin: 'https://music.youtube.com', referer: 'https://music.youtube.com/' },
};

// Strict CSP only for production builds (dev needs the inline HMR preamble).
const cspPlugin = (): Plugin => ({
  name: 'tc-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

// Ad-free YouTube audio in dev and `vite preview`, same handler as the website server.
const ytAudioPlugin = (): Plugin => ({
  name: 'tc-yt-audio',
  configureServer: (server) => void server.middlewares.use((req, res, next) => (req.url?.startsWith('/yta/') && handleYtAudio(req, res) ? undefined : next())),
  configurePreviewServer: (server) => void server.middlewares.use((req, res, next) => (req.url?.startsWith('/yta/') && handleYtAudio(req, res) ? undefined : next())),
});

export default defineConfig({
  plugins: [react(), cspPlugin(), ytAudioPlugin()],
  base: './',
  // YouTube Music search (src/lib/ytmusic.ts): browsers need a same-origin hop.
  server: { port: 5199, strictPort: true, proxy: { '/ytm': YTM } },
  preview: { proxy: { '/ytm': YTM } },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any);
