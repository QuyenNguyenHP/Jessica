import { useEffect, useRef, useState } from 'react'
import { post, type Language } from './provider'

// Decode the browser's native recording at 16 kHz and pack mono PCM16.
async function wav(blob: Blob) {
  const decoder = new OfflineAudioContext(1, 1, 16000)
  const decoded = await decoder.decodeAudioData(await blob.arrayBuffer())
  const samples = decoded.getChannelData(0).subarray(0, 60 * 16000)
  if (samples.length < 2400) throw Error('Bản thu quá ngắn.')
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const label = (offset: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  label(0, 'RIFF')
  view.setUint32(4, buffer.byteLength - 8, true)
  label(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 16000, true)
  view.setUint32(28, 32000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  label(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true))
  return new Blob([buffer], { type: 'audio/wav' })
}

function* segments(text: string) {
  let rest = text.replace(/\s+/g, ' ').trim()
  while (rest.length > 300) {
    const head = rest.slice(0, 300)
    let end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! ')) + 1
    if (!end) end = head.lastIndexOf(' ')
    if (end < 1) end = /[\uD800-\uDBFF]$/.test(head) ? 299 : 300
    yield rest.slice(0, end)
    rest = rest.slice(end).trimStart()
  }
  if (rest) yield rest
}

type VoiceReply = { message: string; reveal: () => void }

export function speechRequest(text: string, language: Language, signal: AbortSignal) {
  return post('tts', { text }, signal, language)
}

export function useVoice(language: Language, send: (text: string, signal: AbortSignal) => Promise<VoiceReply | undefined>) {
  const [waiting, setWaiting] = useState(false)
  const [fallback, setFallback] = useState<VoiceReply | null>(null)
  function showAnswer() {
    fallback?.reveal()
    setFallback(null)
    setNote('')
  }
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [recording, setRecording] = useState(false)
  const [playback, setPlayback] = useState<AnalyserNode | null>(null)
  const current = useRef<AbortController | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  function cancel() {
    setWaiting(false)
    setFallback(null)
    current.current?.abort()
    current.current = null
    setNote('')
    setPlayback(null)
    setRecording(false)
    setBusy(false)
  }
  async function toggle() {
    if (recorder.current?.state === 'recording') {
      recorder.current.stop()
      return
    }
    if (current.current) return
    if (!window.isSecureContext || !navigator.mediaDevices || !window.MediaRecorder)
      return setNote('Hãy mở https://ai.dqtech.cloud trong trình duyệt hỗ trợ mic.')
    const task = new AbortController()
    setFallback(null)
    let hidden: VoiceReply | undefined
    current.current = task
    const { signal } = task
    setBusy(true)
    setNote('Đang mở mic…')
    try {
      const audio = new AudioContext()
      signal.addEventListener('abort', () => void audio.close())
      await audio.resume()
      signal.throwIfAborted()
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      const release = () => stream.getTracks().forEach(track => track.stop())
      if (signal.aborted) return release()
      signal.addEventListener('abort', release)
      const mic = new MediaRecorder(stream)
      recorder.current = mic
      const parts: Blob[] = []
      const started = performance.now()
      const blob = await new Promise<Blob>((resolve, reject) => {
        mic.ondataavailable = e => parts.push(e.data)
        mic.onerror = () => reject(Error('Không thể thu âm.'))
        mic.onstop = () => resolve(new Blob(parts, { type: mic.mimeType }))
        mic.start()
        setRecording(true)
        const tick = () => setNote('Đang thu · ' + Math.floor((performance.now() - started) / 1000) + '/60 s · Ngừng nói để gửi')
        tick()
        const interval = window.setInterval(tick, 1000)
        const stop = window.setTimeout(() => {
          if (mic.state === 'recording') mic.stop()
        }, 60000)
        const analyser = audio.createAnalyser()
        analyser.fftSize = 2048
        const input = audio.createMediaStreamSource(stream)
        input.connect(analyser)
        const samples = new Float32Array(analyser.fftSize)
        let voiced = 0
        let lastSpeech = 0
        const detect = window.setInterval(() => {
          analyser.getFloatTimeDomainData(samples)
          const power = samples.reduce((sum, x) => sum + x * x, 0) / samples.length
          if (power > 0.015 ** 2) {
            voiced++
            lastSpeech = performance.now()
          } else if (voiced >= 5 && performance.now() - lastSpeech >= 800 &&
                     mic.state === 'recording') {
            mic.stop()
          }
        }, 50)
        const clear = () => {
          clearInterval(interval)
          clearInterval(detect)
          input.disconnect()
          clearTimeout(stop)
          release()
        }
        mic.addEventListener('stop', clear)
        signal.addEventListener('abort', clear)
      })
      signal.throwIfAborted()
      const end = performance.now()
      const elapsed = (from: number) => ((performance.now() - from) / 1000).toFixed(2) + ' s'
      setRecording(false)
      setNote('Đang nhận dạng giọng nói…')
      const response = await post('stt', await wav(blob), signal, language)
      const { text } = await response.json()
      signal.throwIfAborted()
      const stt = elapsed(end)
      const agentStart = performance.now()
      setWaiting(true)
      setNote('Đang xử lý giọng nói…')
      hidden = await send(text, signal)
      signal.throwIfAborted()
      if (!hidden) return setNote('')
      const agent = elapsed(agentStart)
      const ttsStart = performance.now()
      let stats = ''
      let previous = Promise.resolve()
      // Buffer only the first playable clip before showing the complete reply.
      for (const part of segments(hidden.message)) {
        if (!/[\p{L}\p{N}]/u.test(part)) continue
        signal.throwIfAborted()
        const r = await speechRequest(part, language, signal)
        const sound = await audio.decodeAudioData(await r.arrayBuffer())
        await previous
        signal.throwIfAborted()
        if (audio.state !== 'running') throw Error('Trình duyệt đã tạm dừng âm thanh.')
        const source = audio.createBufferSource()
        source.buffer = sound
        const meter = audio.createAnalyser()
        meter.fftSize = 1024
        source.connect(meter).connect(audio.destination)
        previous = new Promise<void>(resolve => {
          const finish = () => {
            signal.removeEventListener('abort', finish)
            source.onended = null
            source.disconnect()
            meter.disconnect()
            if (!signal.aborted) setPlayback(null)
            resolve()
          }
          source.onended = finish
          signal.addEventListener('abort', finish, { once: true })
        })
        source.start()
        setPlayback(meter)
        if (hidden) {
          hidden.reveal()
          hidden = undefined
          setWaiting(false)
          stats = 'Nghe sau ' + elapsed(end) + ' · STT ' + stt + ' · Hermes ' + agent + ' · TTS ' +
            (language === 'en' ? 'Lessac ' : 'VAIS-1000 ') + elapsed(ttsStart)
        }
        setNote('Đang phát · ' + stats)
      }
      await previous
      signal.throwIfAborted()
      if (hidden) throw Error('Không có nội dung đọc được.')
      setNote(stats)
    } catch (e) {
      if (hidden && !signal.aborted) setFallback(hidden)
      if (!signal.aborted) setNote(e instanceof DOMException && e.name === 'NotAllowedError'
        ? 'Hãy cho phép dùng mic trong trình duyệt.'
        : e instanceof Error ? e.message : 'Không thể trò chuyện bằng giọng nói.')
    } finally {
      if (current.current === task) {
        task.abort()
        current.current = null
        setWaiting(false)
        recorder.current = null
        setPlayback(null)
        setRecording(false)
        setBusy(false)
      }
    }
  }
  return { note, busy, recording, playback, waiting, fallback, showAnswer, toggle, cancel }
}
