import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { readFileSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'
import { createHandler } from './hermes.mjs'

const host = process.env.JESSICA_BIND
const client = process.env.JESSICA_CLIENT
const port = 5184
if (!host || !client) throw Error('Missing JESSICA_BIND or JESSICA_CLIENT')
const domain = 'ai.dqtech.cloud'
const localHosts = new Set([
  'localhost:' + port,
  '127.0.0.1:' + port,
  '[::1]:' + port,
])
const loopback = (req) =>
  ['127.0.0.1', '::1'].includes(req.socket.remoteAddress)
const tailnet = (req) =>
  req.socket.localAddress === host &&
  req.socket.remoteAddress === client &&
  req.headers.host === host + ':' + port
const local = (req) =>
  loopback(req) &&
  localHosts.has(req.headers.host) &&
  !req.headers['cf-connecting-ip']
const tunnel = (req) =>
  loopback(req) &&
  req.headers.host === domain &&
  isIP(req.headers['cf-connecting-ip']) !== 0
const privateApi = createHandler({ allow: (req) => local(req) || tailnet(req) })
const publicApi = createHandler({
  allow: tunnel,
  origin: 'https://' + domain,
  secure: true,
})
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.vrm': 'application/octet-stream',
}
const files = new Map()
for (const path of [
  'index.html',
  'jessica.vrm',
  ...readdirSync('dist/assets').map((f) => 'assets/' + f),
]) {
  const type = types[extname(path)]
  if (type) files.set('/' + path, { type, data: readFileSync('dist/' + path) })
}
files.set('/', files.get('/index.html'))
function handle(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  )
  const cloud = tunnel(req)
  if (cloud && req.headers['x-forwarded-proto'] !== 'https') {
    if (['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(308, { location: 'https://' + domain + '/' })
    } else res.writeHead(403)
    res.end()
    return
  }
  if (!cloud && !tailnet(req) && !local(req)) {
    res.writeHead(403)
    res.end()
    return
  }
  const api = cloud ? publicApi : privateApi
  api(req, res, () => {
    const file = files.get(req.url.split('?')[0])
    if (!file || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, {
      'content-type': file.type,
      'content-length': file.data.length,
      'cache-control': 'no-cache',
    })
    res.end(req.method === 'HEAD' ? undefined : file.data)
  }).catch(() => {
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
}
for (const address of ['127.0.0.1', '::1', host]) {
  const app = createServer(handle)
  app.listen(port, address)
}
