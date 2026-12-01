import { defineConfig } from 'vite';

// 严格使用 POSIX 路径，禁止反斜杠
export default defineConfig({
  base: './',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020'
  },
  server: {
    host: true,
    port: 5188
  }
});
