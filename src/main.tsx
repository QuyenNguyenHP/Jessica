import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  Download,
  Brain,
  Maximize,
  Minimize,
  ScanFace,
  UserRound,
  PersonStanding,
  RotateCcw,
  MessageCircle,
  Trash2,
  SendHorizontal,
  Hand,
  X,
  Sparkles,
} from 'lucide-react'
import { mount, initial, type Motion, type Mood } from './avatar'
import {
  hermes,
  mock,
  listSkills,
  type Skill,
  type AIProvider,
  type Attachment,
} from './provider'
import '@fontsource-variable/plus-jakarta-sans'
import './style.css'
import { LoginGate, Logout, ChangePassword } from './Login'

const motionLabels: Record<Motion, string> = {
  idle: 'Sẵn sàng',
  wave: 'Đang vẫy tay',
  think: 'Đang suy nghĩ',
  talk: 'Đang nói',
  nod: 'Đang gật đầu',
}
const views = [
  ['Toàn thân', PersonStanding],
  ['Bán thân', UserRound],
  ['Cận mặt', ScanFace],
] as const
const clock = () =>
  new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
type Message = { me: boolean; text: string; time: string; files?: Attachment[] }
const hello = (): Message[] => [
  {
    me: false,
    text: 'Chào anh! Em là Jessica 👋\nHôm nay em có thể giúp gì cho anh?',
    time: clock(),
  },
]
function Logo() {
  return (
    <span className="logo">
      <AudioLines strokeWidth={2.6} />
    </span>
  )
}
function App({ provider }: { provider: AIProvider }) {
  const stage = useRef<HTMLDivElement>(null),
    avatar = useRef<ReturnType<typeof mount> | null>(null)
  const live = useRef({ ...initial }),
    history = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState('Đang tải nhân vật…'),
    [view, setView] = useState(1),
    [wide, setWide] = useState(false)
  const [panel, setPanel] = useState(''),
    [motion, setMotion] = useState<Motion>('idle'),
    [mood, setMood] = useState<Mood>('neutral')
  const [messages, setMessages] = useState(hello),
    [typing, setTyping] = useState(false),
    [partial, setPartial] = useState(''),
    [draft, setDraft] = useState(''),
    [deepReasoning, setDeepReasoning] = useState(false)
  const [skills, setSkills] = useState<Skill[]>([])
  const [notice, setNotice] = useState('')
  const messageInput = useRef<HTMLInputElement>(null)
  async function showSkills() {
    setPanel('Kỹ năng')
    setSkills([])
    setNotice('Đang tải từ server 04…')
    try {
      setSkills(await listSkills())
      setNotice('')
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Không tải được kỹ năng.')
    }
  }
  const timer = useRef(0),
    generation = useRef(0)
  useEffect(() => {
    try {
      avatar.current = mount(stage.current!, live.current, setStatus)
    } catch {
      setStatus('Không thể khởi tạo WebGL 2. Hãy bật tăng tốc phần cứng.')
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setPanel('')
        setWide(false)
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      avatar.current?.dispose()
      window.removeEventListener('keydown', key)
      clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    Object.assign(live.current, { motion, mood })
  }, [motion, mood])
  useEffect(() => {
    const h = history.current!
    h.scrollTop = h.scrollHeight
  }, [messages, typing, partial])
  function play(m: Motion, duration = 3200, emotion?: Mood) {
    clearTimeout(timer.current)
    setMotion(m)
    if (emotion) setMood(emotion)
    timer.current = window.setTimeout(() => {
      setMotion('idle')
      if (emotion) setMood('neutral')
    }, duration)
  }
  function camera(i: number) {
    setView(i)
    avatar.current?.frame(i)
  }
  async function send(text: string) {
    text = text.trim()
    if (!text || typing) return
    const id = ++generation.current
    setDraft('')
    setDeepReasoning(false)
    setMessages((ms) => [...ms, { me: true, text, time: clock() }])
    setPartial('')
    setTyping(true)
    let answer = ''
    try {
      const result = await provider.reply(
        text,
        (delta) => {
          if (id !== generation.current) return
          answer += delta
          setPartial(answer)
        },
        deepReasoning ? 'high' : 'low',
      )
      if (id !== generation.current) return
      setMessages((ms) => [
        ...ms,
        { me: false, text: result.message, time: clock(), files: result.files },
      ])
      if (result.motion !== 'idle' || result.mood !== 'neutral')
        play(
          result.motion,
          Math.min(6000, 2100 + result.message.length * 26),
          result.mood,
        )
    } catch (err) {
      if (id === generation.current) {
        setMessages((ms) => [
          ...ms,
          {
            me: false,
            text: [
              answer,
              err instanceof Error
                ? err.message
                : 'Không thể trả lời. Anh thử lại nhé.',
            ]
              .filter(Boolean)
              .join('\n\n'),
            time: clock(),
          },
        ])
        play('idle')
      }
    } finally {
      if (id === generation.current) {
        setPartial('')
        setTyping(false)
      }
    }
  }
  return (
    <>
      <header>
        <Logo />
        <strong>Jessica</strong>
        <small>v1</small>
      </header>
      <main className={wide ? 'wide' : ''}>
        <section className="stage" aria-label="Nhân vật 3D">
          <div className="stars">
            {Array.from({ length: 96 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: Math.sin(i * 35) * 49 + 50 + '%',
                  top: ((i * 31.7) % 99) + '%',
                  opacity: 0.18 + (i % 6) * 0.1,
                  width: (i % 4) + 1,
                }}
              />
            ))}
          </div>
          <div className="orbit" />
          <div className="orbit two" />
          <div ref={stage} className="canvas" />
          <div className="badge">
            <i />
            {motion !== 'idle'
              ? motionLabels[motion]
              : typing
                ? 'Đang trả lời…'
                : motionLabels.idle}
          </div>
          <button
            className="icon expand"
            title={wide ? 'Thu nhỏ' : 'Mở rộng'}
            onClick={() => setWide(!wide)}
          >
            {wide ? <Minimize /> : <Maximize />}
          </button>
          {status && (
            <div className="loading" role="status">
              {status}
              {status.startsWith('Không') && (
                <button onClick={() => setStatus('')}>
                  <X />
                </button>
              )}
            </div>
          )}
          <nav>
            {views.map(([label, Icon], i) => (
              <button
                key={label}
                aria-pressed={view === i}
                onClick={() => camera(i)}
              >
                <Icon />
                {label}
              </button>
            ))}
            <button title="Đặt lại góc nhìn" onClick={() => camera(view)}>
              <RotateCcw />
            </button>
          </nav>
          <section className="chat" aria-label="Trò chuyện với Jessica">
            <h2>
              <MessageCircle />
              Trò chuyện
              <div className="grow" />
              <span className="mock">
                {provider === mock ? 'Mô phỏng' : 'Hermes · 04'}
              </span>
              {provider !== mock && (
                <button
                  className="skillBtn"
                  onClick={showSkills}
                  title="Kỹ năng"
                >
                  <Sparkles />
                  Kỹ năng
                </button>
              )}
              <button
                className="icon"
                title="Xóa trò chuyện"
                onClick={() => setPanel('Xóa trò chuyện?')}
              >
                <Trash2 />
              </button>
              <button
                className="icon"
                title="Tài khoản"
                aria-label="Tài khoản"
                onClick={() => setPanel('Tài khoản')}
              >
                <UserRound />
              </button>
            </h2>
            <div className="history" ref={history} aria-live="polite">
              {messages.map(({ me, text, time, files }, i) => (
                <article key={i} className={me ? 'me' : ''}>
                  {!me && <Logo />}
                  <div>
                    <b>{me ? 'Bạn' : 'Jessica'}</b> <time>{time}</time>
                    {text && <p>{text}</p>}
                    {files?.map((file) => (
                      <div key={file.url} className="chat-attachment">
                        {file.image && (
                          <img src={file.url} alt={file.name} loading="lazy" />
                        )}
                        <a href={file.url} download={file.name}>
                          <Download aria-hidden="true" />
                          {file.name}
                        </a>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
              {typing && (
                <article>
                  <Logo />
                  {partial ? (
                    <div aria-live="off">
                      <b>Jessica</b>
                      <p className="streamingReply">{partial}</p>
                    </div>
                  ) : (
                    <p>Đang suy nghĩ…</p>
                  )}
                </article>
              )}
            </div>
            {messages.length === 1 && (
              <div className="chips">
                <button onClick={() => send('Chào Jessica!')}>
                  <Hand />
                  Chào Jessica!
                </button>
                <button onClick={() => send('Em làm được gì?')}>
                  <Sparkles />
                  Em làm được gì?
                </button>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                send(draft)
              }}
            >
              <input
                aria-label="Tin nhắn"
                placeholder="Nhập tin nhắn..."
                ref={messageInput}
                maxLength={4000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button
                type="button"
                className="reasoning-toggle"
                aria-label="Suy luận cao cho lượt tiếp theo"
                aria-pressed={deepReasoning}
                title={
                  deepReasoning
                    ? 'Lượt tiếp theo: suy luận cao'
                    : 'Bật suy luận cao cho lượt tiếp theo'
                }
                disabled={typing}
                onClick={() => setDeepReasoning(!deepReasoning)}
              >
                <Brain />
              </button>
              <button aria-label="Gửi" disabled={typing}>
                <SendHorizontal />
              </button>
            </form>
          </section>
        </section>
      </main>
      {panel && (
        <div className="overlay" onClick={() => setPanel('')}>
          <section
            role="dialog"
            aria-label={panel}
            className="card dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>
              {panel}
              <div className="grow" />
              <button title="Đóng" onClick={() => setPanel('')}>
                <X />
              </button>
            </h2>
            {panel === 'Đổi mật khẩu' ? (
              <ChangePassword />
            ) : panel === 'Kỹ năng' ? (
              <>
                <p>
                  {notice ||
                    'Jessica có ' +
                      skills.length +
                      ' kỹ năng đang bật. Chọn một kỹ năng để soạn yêu cầu.'}
                </p>
                <div className="skillList">
                  {skills.map((skill) => (
                    <button
                      key={skill.name}
                      onClick={() => {
                        setDraft(
                          (
                            'Dùng kỹ năng ' +
                            skill.name +
                            ' để ' +
                            draft.replace(/^Dùng kỹ năng [^ ]+ để /, '')
                          ).slice(0, 4000),
                        )
                        setPanel('')
                        messageInput.current?.focus()
                      }}
                    >
                      {skill.name}
                      <small>{skill.category}</small>
                    </button>
                  ))}
                </div>
              </>
            ) : panel === 'Tài khoản' ? (
              <>
                <div className="userActions">
                  <button
                    className="upload"
                    onClick={() => setPanel('Đổi mật khẩu')}
                  >
                    Đổi mật khẩu
                  </button>
                  <Logout />
                </div>
              </>
            ) : (
              <>
                <p>
                  Xóa tin nhắn trên WebUI và bắt đầu phiên mới. Lịch sử trên
                  Hermes vẫn được giữ lại.
                </p>
                <button
                  className="upload"
                  onClick={() => {
                    generation.current++
                    provider.reset?.()
                    setDraft('')
                    setDeepReasoning(false)
                    setMessages(hello())
                    setPartial('')
                    setTyping(false)
                    play('idle', 0, 'neutral')
                    setPanel('')
                  }}
                >
                  Xóa tin nhắn
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(
  <LoginGate>
    <App provider={import.meta.env.MODE === 'test' ? mock : hermes} />
  </LoginGate>,
)
