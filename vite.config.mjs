import { install } from './server/hermes.mjs'
const local = { host: '127.0.0.1', cors: false }
export default {
  server: local,
  preview: local,
  plugins: [
    {
      name: 'local-jessica',
      configureServer: install,
      configurePreviewServer: install,
    },
  ],
}
