import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'

const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const hash = (password, salt) =>
  derive(password, salt, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 192 * 1024 * 1024,
  })
export const configDir = join(homedir(), '.config', 'jessica-webui')
export async function credentials(password) {
  const salt = random()
  return JSON.stringify({
    salt,
    key: (await hash(password, salt)).toString('hex'),
  })
}

export function createAuth(
  file = join(configDir, 'auth.json'),
  secure = false,
) {
  const sessions = new Map(),
    attempts = new Map()
  const lifetime = 8 * 3600
  let busy = false
  function cookie(req, res, value) {
    res.setHeader(
      'Set-Cookie',
      `jessica_${req.socket.localPort}=${value}; HttpOnly; SameSite=Strict; Path=/api/jessica/; Max-Age=${value ? lifetime : 0}${secure ? '; Secure' : ''}`,
    )
  }
  return async function authorize(req, res, body, send) {
    const now = Date.now(),
      route = req.url.startsWith('/api/jessica/attachments/')
        ? 'attachments'
        : req.url.split('/').pop()
    const token = (req.headers.cookie || '')
      .split(/; */)
      .find((s) => s.startsWith('jessica_' + req.socket.localPort + '='))
      ?.split('=')[1]
    for (const [k, v] of sessions) if (v.expiry <= now) sessions.delete(k)
    if (route === 'logout') {
      sessions.delete(token)
      cookie(req, res, '')
      return send(200, { ok: true })
    }
    let raw
    try {
      raw = readFileSync(file, 'utf8')
    } catch {
      return send(503, {
        error: 'Quản trị viên chưa thiết lập tài khoản Jessica.',
      })
    }
    const session = sessions.get(token)
    const valid = session?.version === raw
    if (route === 'session')
      return send(200, {
        authenticated: valid,
        expires: valid ? session.expiry : 0,
      })
    if (route !== 'login' && !valid)
      return send(401, { error: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.' })
    if (route === 'chat' || route === 'skills' || route === 'attachments')
      return token
    // Only the loopback tunnel handler enables secure mode.
    const ip = secure
      ? req.headers['cf-connecting-ip']
      : req.socket.remoteAddress
    for (const [key, times] of attempts)
      if (times.at(-1) < now - 60000) attempts.delete(key)
    const recent = (attempts.get(ip) || []).filter((t) => now - t < 60000)
    if (busy || recent.length >= 5)
      return send(429, { error: 'Vui lòng chờ một phút trước khi thử lại.' })
    attempts.set(ip, [...recent, now])
    busy = true
    try {
      const { salt, key } = JSON.parse(raw)
      const password = body?.password
      if (typeof password !== 'string' || !password || password.length > 256)
        return send(400, { error: 'Mật khẩu không hợp lệ.' })
      const actual = await hash(password, salt)
      if (
        !timingSafeEqual(Buffer.from(key, 'hex'), actual) ||
        body.username !== 'admin'
      )
        return send(401, { error: 'Tên đăng nhập hoặc mật khẩu không đúng.' })
      if (readFileSync(file, 'utf8') !== raw)
        return send(409, { error: 'Mật khẩu vừa thay đổi. Vui lòng thử lại.' })
      attempts.delete(ip)
      if (route === 'password') {
        const next = body.newPassword
        if (
          typeof next !== 'string' ||
          next.length < 12 ||
          next.length > 256 ||
          next === password
        )
          return send(400, {
            error: 'Chọn mật khẩu mới khác mật khẩu cũ, từ 12 đến 256 ký tự.',
          })
        const temp = file + '.' + random()
        raw = await credentials(next)
        writeFileSync(temp, raw, { mode: 0o600, flag: 'wx' })
        renameSync(temp, file)
        sessions.clear()
      }
      sessions.delete(token)
      const id = random(),
        expiry = Date.now() + lifetime * 1000
      sessions.set(id, { expiry, version: raw })
      cookie(req, res, id)
      return send(200, { authenticated: true, expires: expiry })
    } finally {
      busy = false
    }
  }
}
