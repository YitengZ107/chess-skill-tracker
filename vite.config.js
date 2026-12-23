import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function publicApiProxy(target, prefix) {
  return {
    target,
    changeOrigin: true,
    rewrite: path => path.slice(prefix.length),
    configure: server => {
      server.on('proxyReq', request => {
        for (const name of request.getHeaderNames()) {
          if (name !== 'host') request.removeHeader(name)
        }
        request.setHeader('Accept', request.path.startsWith('/api/games/user/')
          ? 'application/x-ndjson'
          : 'application/json')
        request.setHeader('User-Agent', 'ChessTracker/0.1')
      })
    },
  }
}

const proxy = {
  // History uses its own upstream. Never forward its bearer key to a chess provider.
  '^/api/v1/(?:analyses|jobs)(?:/|\\?|$)': {
    target: process.env.HISTORY_PROXY_TARGET || 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '^/api/chesscom/pub/player/[a-zA-Z0-9_-]+(?:/games/(?:archives|[0-9]{4}/[0-9]{2}))?$':
    publicApiProxy('https://api.chess.com', '/api/chesscom'),
  '^/api/lichess/api/(?:user|games/user)/[a-zA-Z0-9_-]+(?:\\?.*)?$':
    publicApiProxy('https://lichess.org', '/api/lichess'),
}

export default defineConfig({
  plugins: [react()],
  server: { port: 5174, strictPort: true, proxy },
  preview: { port: 4174, strictPort: true, proxy },
})
