import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '')
  const proxy = {
    '/socket.io': { target: 'http://127.0.0.1:' + (env.PORT || 4100), ws: true },
    '/api': { target: 'http://127.0.0.1:' + (env.PORT || 4100) },
  }
  return {
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|react-router-dom|scheduler)/ },
              { name: 'query', test: /node_modules[\\/]@tanstack[\\/]react-query/ },
              { name: 'charts', test: /node_modules[\\/](recharts|d3-|victory-vendor)/ },
              { name: 'motion', test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)/ },
            ],
          },
        },
      },
    },
    plugins: [react(), tailwind()],
    server: { proxy, strictPort: true, fs: { allow: ['.', '../node_modules'] } },
    preview: { proxy },
    define: { __LOCAL_MAIL__: JSON.stringify(mode === 'development' && !env.SMTP_HOST) },
  }
})
