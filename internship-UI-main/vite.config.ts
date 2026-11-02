import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'


function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    resolveId(id) {
      if (id.startsWith('figma:asset/')) {
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

export default defineConfig({
  plugins: [
    figmaAssetResolver(),
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src/app'),
    },
  },
  server: {
    proxy: {
      '/auth': 'http://localhost:3001',
      '/rrs':  'http://localhost:3001',
      '/teams': 'http://localhost:3001',
      '/arb':  'http://localhost:3001',
      '/agents': 'http://localhost:3001',
      '/notifications': 'http://localhost:3001',
      '/approval-requests': 'http://localhost:3001',
      '/my-approvals': 'http://localhost:3001',
      // registry (use cases, ARBs, number ledger) and post-deployment tracking were missing, so locally
      // those calls got index.html back and the pickers looked empty
      '/registry': 'http://localhost:3001',
      '/deployments': 'http://localhost:3001',
      '/analytics': 'http://localhost:3001',
    },
  },
})
