import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const API = 'http://localhost:3000';

// /tasks is also a page in the app: a browser opening it (Accept: text/html) gets the app, API calls still go to the server.
const api = (): ProxyOptions => ({
  target: API,
  bypass: (req) => (req.headers.accept?.includes('text/html') ? '/index.html' : undefined),
});

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/auth': api(),
      '/orgs': api(),
      '/tasks': api(),
      '/uploads': api(),
    },
  },
});
