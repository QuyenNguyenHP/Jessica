export type Attachment = { name: string; url: string; image: boolean }
import type { Mood, Motion } from './avatar'
export interface Reply {
  message: string
  files?: Attachment[]
  mood: Mood
  motion: Motion
}
export type Reasoning = 'low' | 'high'
export type Language = 'vi' | 'en'
export interface AIProvider {
  reset?(): void
  reply(
    text: string,
    onDelta?: (text: string) => void,
    reasoning?: Reasoning,
    language?: Language,
  ): Promise<Reply>
}
export const mock: AIProvider = {
  async reply(text) {
    await new Promise((r) => setTimeout(r, 1500))
    const q = text.toLowerCase()
    if (/vẫy|chào|hello|^hi\b/.test(q))
      return {
        message: 'Chào anh! Em là Jessica. Rất vui được gặp anh! 👋',
        motion: /vẫy tay/.test(q) ? 'wave' : 'idle',
        mood: 'neutral',
      }
    if (/làm được|làm gì|giới thiệu|là ai/.test(q))
      return {
        message:
          'Em có thể vẫy tay, gật đầu, trò chuyện và thể hiện cảm xúc. Anh thử nhắn “Cười lên” nhé!',
        motion: 'idle',
        mood: 'neutral',
      }
    if (/mệt|anh buồn/.test(q))
      return {
        message: 'Em đang lắng nghe đây. Anh muốn kể thêm cho em nghe không?',
        motion: 'idle',
        mood: 'neutral',
      }
    if (/cười lên|mỉm cười/.test(q))
      return {
        message: 'Một nụ cười dành cho anh đây! 😊',
        motion: 'nod',
        mood: 'happy',
      }
    if (/tỏ vẻ ngạc nhiên/.test(q))
      return { message: 'Ồ, thật thế sao?', motion: 'idle', mood: 'surprised' }
    if (/gật đầu/.test(q))
      return { message: 'Được chứ anh!', motion: 'nod', mood: 'neutral' }
    return {
      message:
        'Em đang chạy ở chế độ mô phỏng nên chỉ hiểu một số câu có sẵn. Anh thử “Vẫy tay” hoặc “Gật đầu” nhé!',
      motion: 'idle',
      mood: 'neutral',
    }
  },
}

export type Skill = { name: string; category: string }
export async function request(
  path: string,
  data: object,
  signal?: AbortSignal,
) {
  const r = await post(path, data, signal)
  if (!r.headers.get('content-type')?.includes('application/json'))
    throw new Error('Cần chạy WebUI bằng npm run dev hoặc npm run preview.')
  return r.json()
}

export async function post(path: string, data: object, signal?: AbortSignal, language: Language = 'vi') {
  const r = await fetch('/api/jessica/' + path, {
    method: 'POST',
    headers: { 'Content-Type': data instanceof Blob ? data.type : 'application/json',
      'X-Jessica': 'webui', 'X-Jessica-Language': language },
    body: data instanceof Blob ? data : JSON.stringify(data),
    signal,
  })
  if (r.status === 401 && path !== 'login' && path !== 'password')
    window.dispatchEvent(new Event('signedOut'))
  if (!r.ok) {
    const response = await r.json().catch(() => ({}))
    throw Object.assign(new Error(response.error || 'Không thể kết nối Jessica.'), {
      code: response.code,
    })
  }
  return r
}

async function streamReply(
  text: string,
  signal: AbortSignal,
  reasoning: Reasoning,
  language: Language,
  onDelta?: (text: string) => void,
) {
  const response = await post(
    'chat',
    { text, thread, stream: true, reasoning },
    signal,
    language,
  )
  if (response.headers.get('content-type')?.includes('application/json'))
    return response.json() as Promise<{
      thread: string
      message: string
      files?: Attachment[]
    }>
  if (
    !response.body ||
    !response.headers.get('content-type')?.startsWith('text/event-stream')
  )
    throw new Error('Máy chủ không trả về luồng phản hồi Jessica.')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done)
        throw new Error('Kết nối bị ngắt trước khi Jessica trả lời xong.')
      buffer += value
      let end: number
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const record = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        if (!record.startsWith('data: ')) continue
        const event = JSON.parse(record.slice(6))
        if (event.type === 'delta') onDelta?.(event.text)
        if (event.type === 'error') throw new Error(event.error)
        if (event.type === 'done')
          return {
            thread: event.thread as string,
            message: event.message as string,
            files: event.files as Attachment[] | undefined,
          }
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
export const listSkills = async (): Promise<Skill[]> =>
  (await request('skills', {})).skills
let thread: string | undefined
let pending: AbortController | undefined
export const hermes: AIProvider = {
  reset() {
    pending?.abort()
    thread = undefined
  },
  async reply(text, onDelta, reasoning = 'low', language = 'vi') {
    const task = new AbortController()
    pending = task
    let buffer = ''
    let terminator = ''
    const prefixes = ['<jessica-avatar', 'MEDIA:']
    const data = await streamReply(text, task.signal, reasoning, language, (delta) => {
      buffer += delta
      while (buffer) {
        if (terminator) {
          const end = buffer.indexOf(terminator)
          if (end < 0) {
            buffer = ''
            break
          }
          buffer = buffer.slice(end + (terminator === '\n' ? 0 : 1))
          terminator = ''
          continue
        }
        const marker = /<jessica-avatar|MEDIA:/.exec(buffer)
        if (marker) {
          onDelta?.(buffer.slice(0, marker.index))
          buffer = buffer.slice(marker.index + marker[0].length)
          terminator = marker[0] === 'MEDIA:' ? '\n' : '>'
          continue
        }
        let tail = Math.min(
          Math.max(...prefixes.map((prefix) => prefix.length)) - 1,
          buffer.length,
        )
        while (
          tail > 0 &&
          !prefixes.some((prefix) => prefix.startsWith(buffer.slice(-tail)))
        )
          tail--
        const end = buffer.length - tail
        onDelta?.(buffer.slice(0, end))
        buffer = buffer.slice(end)
        break
      }
    }).finally(() => {
      if (pending === task) pending = undefined
    })
    task.signal.throwIfAborted()
    thread = data.thread
    const tag = data.message.match(
      /(?:^|\n)[ \t]*<jessica-avatar motion="(idle|wave|think|talk|nod)" mood="(neutral|happy|sad|angry|surprised)"\s*\/>\s*$/,
    )
    return {
      message: data.message.replace(/<jessica-avatar[^>]*(?:>|$)/g, '').trim(),
      files: data.files,
      motion: (tag?.[1] as Motion | undefined) ?? 'idle',
      mood: (tag?.[2] as Mood | undefined) ?? 'neutral',
    }
  },
}
