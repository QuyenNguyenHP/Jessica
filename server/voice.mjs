import { request } from 'node:http'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { configDir } from './auth.mjs'

function worker(kind, data, signal, direct, language) {
  const socket = kind === 'tts' ? 'piper.sock' : 'voice.sock'
  const path = '/' + kind + '/' + language
  return new Promise((resolve, reject) => {
    const finish = raw => {
      try { resolve(JSON.parse(raw)) } catch (error) { reject(error) }
    }
    if (!direct) {
      // Dev server uses the same private socket on server 04 via verified SSH.
      const proc = execFile('ssh', [
        '-T', '-oBatchMode=yes', '-oConnectTimeout=8', '-oStrictHostKeyChecking=yes',
        'pc@100.86.5.3', 'curl -fsS --unix-socket ~/.config/jessica-webui/' + socket + ' --data-binary @- http://localhost' + path,
      ], { signal, maxBuffer: 12000000 }, (err, out) => err ? reject(err) : finish(out))
      proc.stdin.on('error', reject)
      proc.stdin.end(data)
      return
    }
    const client = request({
      socketPath: join(configDir, socket), method: 'POST', path,
      headers: { 'content-length': data.length }, signal,
    }, response => {
      const parts = []
      response.on('error', reject)
      response.on('data', chunk => parts.push(chunk))
      response.on('end', () => finish(Buffer.concat(parts).toString()))
    })
    client.on('error', reject)
    client.end(data)
  })
}
export function validWav(b) {
  return b.length > 44 && b.length <= 1920044 && b.length % 2 === 0 &&
    b.toString('ascii', 0, 4) === 'RIFF' && b.readUInt32LE(4) === b.length - 8 &&
    b.toString('ascii', 8, 16) === 'WAVEfmt ' && b.readUInt32LE(16) === 16 &&
    b.readUInt16LE(20) === 1 && b.readUInt16LE(22) === 1 &&
    b.readUInt32LE(24) === 16000 && b.readUInt32LE(28) === 32000 &&
    b.readUInt16LE(32) === 2 && b.readUInt16LE(34) === 16 &&
    b.toString('ascii', 36, 40) === 'data' && b.readUInt32LE(40) === b.length - 44
}

export async function voiceRequest(kind, req, res, send, signal, direct = true) {
  const stt = kind === 'stt'
  const fail = (code, error) => send(code, { error })
  let data
  const language = req.headers?.['x-jessica-language'] ?? 'vi'
  if (!['vi', 'en'].includes(language)) return fail(400, 'Ngôn ngữ không hợp lệ.')
  try {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      if ((size += chunk.length) > (stt ? 1920044 : 4096))
        return fail(413, 'Dữ liệu quá dài.')
      chunks.push(chunk)
    }
    data = Buffer.concat(chunks)
    if (stt) {
      if (!validWav(data)) return fail(400, 'Bản thu không hợp lệ.')
    } else {
      const { text, engine, voice } = JSON.parse(data.toString())
      if (engine !== undefined || voice !== undefined)
        return fail(400, 'Hãy tải lại trang để chọn ngôn ngữ.')
      if (typeof text !== 'string' || !text.trim() || text.length > 300)
        return fail(400, 'Đoạn đọc không hợp lệ.')
      data = Buffer.from(JSON.stringify({ text }))
    }
  } catch {
    return fail(400, 'Dữ liệu giọng nói không hợp lệ.')
  }
  try {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(90000)])
    const result = await worker(kind, data, deadline, direct, language)
    if (result.error) throw Error()
    if (stt) {
      const text = result.text.trim()
      if (!text) return fail(422, 'Chưa nghe rõ. Anh thử nói lại nhé.')
      return send(200, { text })
    }
    const audio = Buffer.from(result.audioContent, 'base64')
    if (!audio.length) throw Error()
    res.writeHead(200, { 'content-type': 'audio/wav', 'cache-control': 'no-store' })
    res.end(audio)
  } catch {
    if (!signal.aborted) fail(502, stt ? 'Không thể nhận dạng trên server 04.' :
      'Không thể tạo giọng đọc Piper trên server 04.')
  }
}
