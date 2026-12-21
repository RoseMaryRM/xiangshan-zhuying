import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [uni()],
  server: {
    port: 5173,
    proxy: {
      // H5 开发时把 /api 代理到本地后端（8787），避免跨域
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
      // 上传的图片（头像等）静态资源同样代理到本地后端
      '/uploads': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
})
