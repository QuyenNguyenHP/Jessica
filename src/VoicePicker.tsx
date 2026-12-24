import { useEffect, useRef, useState } from 'react'
import { speechRequest } from './voice'
import type { Language } from './provider'

export function VoicePicker({ language, busy }: { language: Language; busy: boolean }) {
  const english = language === 'en'
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  function stop() {
    active.current?.abort()
    active.current = null
    setPlaying(false)
  }
  async function preview() {
    if (active.current) return stop()
    const task = new AbortController()
    active.current = task
    setPlaying(true)
    setError('')
    try {
      const audio = new AudioContext()
      task.signal.addEventListener('abort', () => void audio.close())
      await audio.resume()
      const response = await speechRequest(english ? 'Hello! How can I help you today?' : 'Chào anh, hôm nay anh muốn em giúp gì nào?', language, task.signal)
      const sound = await audio.decodeAudioData(await response.arrayBuffer())
      if (task.signal.aborted) return
      const source = audio.createBufferSource()
      source.buffer = sound
      source.connect(audio.destination)
      source.onended = () => { if (active.current === task) stop() }
      source.start()
    } catch (e) {
      if (task.signal.aborted) return
      setError(e instanceof Error ? e.message : 'Không phát được mẫu.')
      stop()
    }
  }
  return <>
    <p>Giọng đọc Jessica · {english ? 'English (US) · Lessac' : 'Tiếng Việt · VAIS-1000'}</p>
    <button className="upload" disabled={busy} onClick={preview}>{playing ? 'Dừng thử' : 'Nghe thử'}</button>
    {error && <p role="alert">{error}</p>}
  </>
}
