import { defineConfig } from 'vite';
import { resolve } from 'node:path';

import { fetchFollowPage, fetchMediaPage } from './electron/bilibili.mjs';

function biliRoute(server) {
  server.middlewares.use('/bili', async (req, res, next) => {
    const path = /^\/([1-9]\d{0,19})\/([12])\/([1-9]\d{0,3})$/.exec(req.url);
    const media = /^\/media\/([1-9]\d{0,19})$/.exec(req.url);
    if ((!path && !media) || req.method !== 'GET' || req.headers['x-anima-list'] !== '1') return next();
    try {
      if (media) {
        const html = await fetchMediaPage(fetch, media[1]);
        res.writeHead(200, { 'Content-Type':'text/plain; charset=utf-8', 'Cache-Control':'no-store' });
        return res.end(html);
      }
      const data = await fetchFollowPage(fetch, path[1], Number(path[2]), Number(path[3]));
      res.writeHead(200, { 'Content-Type':'application/json', 'Cache-Control':'no-store' });
      res.end(JSON.stringify(data));
    } catch {
      res.writeHead(502).end();
    }
  });
}

export default defineConfig({
  plugins: [{name:'bili-follow', configureServer:biliRoute, configurePreviewServer:biliRoute}],
  root: 'www',
  base: './',
  build: {
    outDir: resolve('dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve('www/index.html'),
    },
  },
  server: {
    port: 5173,
  },
});
