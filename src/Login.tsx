import { useEffect, useState, type ReactNode, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import logo from './dqtech.png'
import { hermes, request } from './provider'
import './login.css'

function Password({ label = 'Mật khẩu', name = 'password', focus = false }) {
  const [shown, toggle] = useState(false)
  return (
    <div className="credential">
      <label htmlFor={name}>{label}</label>
      <div>
        <input
          id={name}
          name={name}
          type={shown ? 'text' : 'password'}
          autoComplete={
            name === 'password' ? 'current-password' : 'new-password'
          }
          required
          maxLength={256}
          autoFocus={focus}
        />
        <button
          type="button"
          aria-label={(shown ? 'Ẩn ' : 'Hiện ') + label.toLowerCase()}
          onClick={() => toggle(!shown)}
        >
          {shown ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  )
}

function AuthForm({
  change = false,
  done,
}: {
  change?: boolean
  done: () => void
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const data = new FormData(e.currentTarget)
    if (change && data.get('newPassword') !== data.get('confirm')) {
      setError('Hai mật khẩu mới chưa khớp.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await request(change ? 'password' : 'login', {
        username: change ? 'admin' : String(data.get('username')).trim(),
        password: data.get('password'),
        newPassword: data.get('newPassword'),
      })
      done()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể kết nối máy chủ.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="authForm" onSubmit={submit}>
      {!change && (
        <div className="credential">
          <label htmlFor="username">Tên đăng nhập</label>
          <input
            id="username"
            name="username"
            defaultValue="admin"
            autoComplete="username"
            required
          />
        </div>
      )}
      <Password focus label={change ? 'Mật khẩu hiện tại' : 'Mật khẩu'} />
      {change && (
        <>
          <Password
            name="newPassword"
            label="Mật khẩu mới (ít nhất 12 ký tự)"
          />
          <Password name="confirm" label="Nhập lại mật khẩu mới" />
        </>
      )}
      <div role="alert">{error}</div>
      <button className="submitAuth" disabled={busy}>
        {busy ? 'Đang xác thực…' : change ? 'Lưu mật khẩu' : 'Đăng nhập'}
      </button>
    </form>
  )
}
export function ChangePassword() {
  const [success, set] = useState(false)
  return success ? (
    <p role="status">Đã đổi mật khẩu. Các phiên khác đã đăng xuất.</p>
  ) : (
    <AuthForm
      change
      done={() => {
        hermes.reset?.()
        set(true)
        window.dispatchEvent(new Event('sessionChanged'))
      }}
    />
  )
}
export function Logout() {
  const [failed, set] = useState(false)
  return (
    <button
      className="upload"
      onClick={async () => {
        try {
          await request('logout', {})
          window.dispatchEvent(new Event('signedOut'))
          const notify = new BroadcastChannel('jessica-auth')
          notify.postMessage('logout')
          notify.close()
        } catch {
          set(true)
        }
      }}
    >
      {failed ? 'Lỗi kết nối. Thử đăng xuất lại' : 'Đăng xuất'}
    </button>
  )
}
export function LoginGate({ children }: { children: ReactNode }) {
  const [state, set] = useState<'checking' | 'guest' | 'ready'>('checking')
  const [error, message] = useState('')
  useEffect(() => {
    let timeout = 0,
      seq = 0
    const out = () => {
      seq++
      clearTimeout(timeout)
      hermes.reset?.()
      set('guest')
    }
    const check = async () => {
      const id = ++seq
      try {
        const info = await request('session', {})
        if (id !== seq) return
        if (!info.authenticated) {
          out()
          return
        }
        message('')
        set('ready')
        clearTimeout(timeout)
        timeout = window.setTimeout(out, Math.max(0, info.expires - Date.now()))
      } catch (e) {
        if (id === seq) {
          out()
          message(e instanceof Error ? e.message : 'Không thể kết nối Jessica.')
        }
      }
    }
    const channel = new BroadcastChannel('jessica-auth')
    channel.onmessage = out
    window.addEventListener('signedOut', out)
    window.addEventListener('sessionChanged', check)
    check()
    return () => {
      seq++
      clearTimeout(timeout)
      channel.close()
      window.removeEventListener('signedOut', out)
      window.removeEventListener('sessionChanged', check)
    }
  }, [])
  if (state === 'ready') return children
  return (
    <div className="loginShell">
      <section className="loginCard">
        <img alt="DQ.Tech" src={logo} />
        <span>JESSICA</span>
        <h1>Chào mừng trở lại</h1>
        <p>Đăng nhập để trò chuyện với Jessica.</p>
        {state === 'checking' ? (
          <p>Đang kiểm tra phiên…</p>
        ) : (
          <>
            <AuthForm
              done={() => window.dispatchEvent(new Event('sessionChanged'))}
            />
            {error && <p role="alert">{error}</p>}
          </>
        )}
      </section>
    </div>
  )
}
