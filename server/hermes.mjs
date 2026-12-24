import { createAttachments } from './attachments.mjs'
import { createAuth } from './auth.mjs'
import { voiceRequest } from './voice.mjs'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'

const ssh = [
  '-T',
  '-oBatchMode=yes',
  '-oConnectTimeout=8',
  '-oStrictHostKeyChecking=yes',
  '-oClearAllForwardings=yes',
  'pc@100.86.5.3',
]
const skills =
  'COLUMNS=240 NO_COLOR=1 /home/pc/.local/bin/jessica skills list --enabled-only'
const validId = /^[A-Za-z0-9_-]{1,160}$/
const offline =
  'Không kết nối được Jessica trên server 04. Kiểm tra Tailscale, SSH và Hermes.'
function run({ text, id, reasoning = 'low', language }, signal, direct, onDelta) {
  return new Promise((resolve, reject) => {
    const listing = text === undefined
    if (id && !validId.test(id)) return reject(new Error(offline))
    // Only allowlisted arguments and validated session IDs enter the SSH command.
    const level = reasoning === 'high' ? 'high' : 'low'
    const options = { stdio: ['pipe', 'pipe', 'ignore'] }
    const jessica = '/home/pc/.local/bin/jessica'
    const command = listing
      ? [jessica, 'skills', 'list', '--enabled-only']
      : id
        ? [
            '/usr/bin/python3',
            '/home/pc/jessica-webui/server/hermes-resume.py',
            level,
            id,
          ]
        : [
            jessica,
            'chat',
            '--query-file',
            '-',
            '--format',
            'stream-json',
            '--source',
            'tool',
            '--reasoning',
            level,
          ]
    const remote = listing ? skills : command.join(' ')
    const [executable, ...args] = command
    const proc = direct
      ? spawn(executable, args, {
          ...options,
          cwd: '/home/pc',
          env: { ...process.env, COLUMNS: '240', NO_COLOR: '1' },
        })
      : spawn('ssh', [...ssh, remote], options)
    const stop = () => proc.kill('SIGKILL')
    const timer = setTimeout(stop, listing ? 20000 : 180000)
    signal.addEventListener('abort', stop, { once: true })
    proc.on('error', () => reject(new Error(offline)))
    proc.stdin.on('error', () => {})
    let result,
      bytes = 0
    const list = []
    createInterface({ input: proc.stdout }).on('line', (line) => {
      if ((bytes += line.length) > 4000000) {
        stop()
        return
      }
      if (listing) {
        const [, name, category, , , status] = line
          .split('│')
          .map((s) => s.trim())
        if (status === 'enabled' && name) list.push({ name, category })
      } else {
        let event
        try {
          event = JSON.parse(line)
        } catch {
          return
        }
        if (event?.type === 'result') result = event
        if (event?.type === 'text' && typeof event.text === 'string')
          onDelta?.(event.text)
      }
    })
    proc.on('close', (code, sig) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      if (sig)
        return reject(
          new Error(
            'Đã ngắt chờ phản hồi. Tác vụ trên server có thể vẫn chạy.',
          ),
        )
      if (code === 0 && listing && list.length) return resolve({ skills: list })
      if (
        code === 0 &&
        result?.exit_code === 0 &&
        typeof result.text === 'string' &&
        result.text.trim() &&
        typeof result.session_id === 'string' &&
        validId.test(result.session_id)
      )
        return resolve({ message: result.text.trim(), id: result.session_id })
      reject(
        new Error(
          result
            ? 'Hermes chưa trả lời được. Kiểm tra gateway và nhà cung cấp model.'
            : offline,
        ),
      )
    })
    const instruction = language === 'en'
      ? 'For this turn, reply in English, even if previous turns were in Vietnamese.'
      : 'Ở lượt này hãy trả lời bằng tiếng Việt, kể cả khi các lượt trước bằng tiếng Anh.'
    proc.stdin.end(listing ? '' : '[Jessica WebUI]\n' + instruction + '\n' + text)
  })
}

export function install(server) {
  server.middlewares.use(createHandler())
}
export function createHandler(direct = null) {
  const auth = createAuth(undefined, direct?.secure)
  const sessions = new Map()
  const attachments = createAttachments()
  let active = 0
  return async (req, res, next) => {
    const path = req.url
    const voice = path.match(/^\/api\/jessica\/(stt|tts)$/)?.[1]
    const download = path.match(
      /^\/api\/jessica\/attachments\/([a-f0-9-]{36})$/,
    )
    if (
      !download && !voice &&
      !/^\/api\/jessica\/(login|logout|session|password|skills|chat)$/.test(
        path,
      )
    )
      return next()
    const send = (code, data) => {
      res.writeHead(code, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      })
      res.end(JSON.stringify(data))
    }
    const host = req.headers.host
    const allowed = direct
      ? direct.allow(req)
      : ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(
          req.socket.remoteAddress,
        ) && /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host)
    if (download) {
      if (
        !allowed ||
        req.method !== 'GET' ||
        req.headers['sec-fetch-site'] === 'cross-site'
      )
        return send(403, { error: 'Yêu cầu WebUI không hợp lệ.' })
      const owner = await auth(req, res, undefined, send)
      if (owner) await attachments.download(download[1], owner, res, send)
      return
    }
    if (
      !allowed ||
      req.headers.origin !== (direct?.origin ?? 'http://' + host) ||
      req.method !== 'POST' ||
      req.headers['content-type'] !== (voice === 'stt' ? 'audio/wav' : 'application/json') ||
      req.headers['x-jessica'] !== 'webui'
    )
      return send(403, { error: 'Yêu cầu WebUI không hợp lệ.' })
    const controller = new AbortController()
    res.on('close', () => controller.abort())
    if (voice) {
      if (!(await auth(req, res, undefined, send))) return
      if (active >= 3) return send(429, { error: 'Jessica đang bận.' })
      active++
      try {
        await voiceRequest(voice, req, res, send, controller.signal, Boolean(direct))
      } finally {
        active--
      }
      return
    }
    let body = ''
    try {
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 12000)
          return send(413, { error: 'Tin nhắn quá dài.' })
      }
      body = JSON.parse(body)
    } catch {
      return send(400, { error: 'Yêu cầu không hợp lệ.' })
    }
    let owner
    try {
      owner = await auth(req, res, body, send)
    } catch {
      return send(500, {
        error: 'Không thể xác thực. Kiểm tra cấu hình Jessica.',
      })
    }
    if (!owner) return
    if (active >= 3)
      return send(429, { error: 'Đang bận. Vui lòng thử lại sau.' })
    const listing = path.endsWith('/skills')
    const language = req.headers['x-jessica-language'] ?? 'vi'
    if (!['vi','en'].includes(language)) return send(400, { error: 'Ngôn ngữ không hợp lệ.' })
    const now = Date.now()
    for (const [key, s] of sessions)
      if (!s.busy && s.expires < now) sessions.delete(key)
    const token = body?.thread || randomUUID()
    const session = sessions.get(token)
    if (!listing) {
      if (body?.mode !== undefined)
        return send(400, { error: 'Hãy tải lại trang Jessica để cập nhật.' })
      if (
        body?.reasoning !== undefined &&
        !['low', 'high'].includes(body.reasoning)
      )
        return send(400, { error: 'Mức suy luận không hợp lệ.' })
      if (
        typeof body?.text !== 'string' ||
        !body.text.trim() ||
        body.text.length > 4000
      )
        return send(400, { error: 'Tin nhắn không hợp lệ.' })
      if (body.thread && session?.owner !== owner)
        return send(409, {
          error: 'Phiên đã hết hạn. Hãy bắt đầu cuộc trò chuyện mới.',
        })
      if (session?.busy) return send(409, { error: 'Jessica đang trả lời.' })
      if (session) session.busy = true
    }
    const streaming = !listing && body.stream === true
    let heartbeat
    const emit = (event) => {
      if (!res.destroyed) res.write('data: ' + JSON.stringify(event) + '\n\n')
    }
    active++
    try {
      if (streaming) {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store, no-transform',
        })
        res.flushHeaders()
        heartbeat = setInterval(() => {
          if (!res.destroyed) res.write(': ping\n\n')
        }, 15000)
      }
      const data = await run(
        listing
          ? {}
          : { text: body.text, id: session?.id, reasoning: body.reasoning, language },
        controller.signal,
        direct,
        streaming ? (text) => emit({ type: 'delta', text }) : undefined,
      )
      if (listing) return send(200, data)
      sessions.set(token, {
        owner,
        id: data.id,
        expires: Date.now() + 86400000,
      })
      const reply = await attachments.prepare(
        data.message,
        owner,
        Boolean(direct),
      )
      if (streaming) emit({ type: 'done', thread: token, ...reply })
      else send(200, { thread: token, ...reply })
    } catch (e) {
      if (streaming) emit({ type: 'error', error: e.message })
      else if (!res.destroyed) send(502, { error: e.message })
    } finally {
      clearInterval(heartbeat)
      if (streaming) res.end()
      active--
      if (session) session.busy = false
    }
  }
}
