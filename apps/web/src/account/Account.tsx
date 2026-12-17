import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, KeyRound, LoaderCircle, LogOut, Mail, ShieldCheck, UserRound } from 'lucide-react'
import { api, getAuth, setAuth } from '../api'
import { isTest, login, readChallenge, sendChallenge, type Challenge, type Profile } from './auth'
import { Modal } from '../Modal'
import Settings from './Settings'
import './account.css'

type Props = {
  mode: 'login' | 'profile' | 'settings'
  onClose: () => void
  onChange: () => void
}

const localMail = import.meta.env.DEV && typeof location !== 'undefined' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)

function message(error: unknown) {
  if ((error as { code?: string })?.code === 'VERIFICATION_FAILED') return '验证码错误或已失效，请核对后重试'
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function Login({ onChange, onClose }: Omit<Props, 'mode'>) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [now, setNow] = useState(Date.now)
  const [busy, setBusy] = useState<'login' | 'send' | ''>('')
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const emailInput = useRef<HTMLInputElement>(null)
  const test = isTest(email)
  const remaining = challenge ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000)) : 0
  const tick = !!challenge && Date.parse(challenge.expiresAt) > now
  useEffect(() => {
    if (!tick) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [tick])
  useEffect(() => () => pending.current?.abort(), [])

  async function submit(send: boolean) {
    if (busy || !emailInput.current?.reportValidity()) return
    const address = email.trim()
    if (send && remaining) return
    setError('')
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    setBusy(send ? 'send' : 'login')
    try {
      if (send) {
        const sent = await sendChallenge(address, signal)
        if (signal.aborted) return
        setChallenge(sent)
        setCode('')
        setNow(Date.now())
        requestAnimationFrame(() => input.current?.focus())
        return
      }
      if (!await login(address, code, challenge, signal)) return
      setCode('')
      onChange()
      onClose()
    } catch (err) {
      if (!signal.aborted) {
        setError(message(err))
        if (!send) requestAnimationFrame(() => input.current?.focus())
      }
    } finally {
      if (!signal.aborted) setBusy('')
    }
  }

  function changeAddress(value: string) {
    if (value.trim().toLowerCase() !== email.trim().toLowerCase()) {
      setChallenge(value.includes('@') ? readChallenge(value) : null)
      setCode('')
      setError('')
      setNow(Date.now())
    }
    setEmail(value)
  }

  return <form className="ac-login" onSubmit={event => { event.preventDefault(); void submit(false) }}>
    <p className="ac-subtle">{test ? '使用管理员提供的测试账号和固定登录码。' : '首次验证邮箱后自动创建账号，学习记录可跨设备同步。'}</p>
    <label className="ac-label" htmlFor="ac-email">邮箱地址</label>
    <div className="ac-field"><Mail size={17} /><input ref={emailInput} id="ac-email" type="email" autoFocus required autoCapitalize="none"
      maxLength={254} autoComplete="email" disabled={!!busy} value={email} placeholder="请输入邮箱地址" onChange={e => changeAddress(e.target.value)} /></div>
    <label className="ac-label" htmlFor="ac-code">{test ? '测试登录码' : '邮箱验证码'}</label>
    <div className="ac-field">
      {test ? <KeyRound size={17} /> : <ShieldCheck size={17} />}
      <input ref={input} id="ac-code" value={code} disabled={!!busy} type={test ? 'password' : 'text'}
        inputMode={test ? 'text' : 'numeric'} autoComplete={test ? 'off' : 'one-time-code'}
        placeholder={test ? '16 位测试登录码' : '6 位验证码'} maxLength={test ? 16 : 6}
        onChange={e => { setError(''); setCode(test ? e.target.value : e.target.value.replace(/\D/g, '')) }}
        />
      {!test && <button type="button" onClick={() => void submit(true)} disabled={!!busy || remaining > 0} className="ac-send">
        {remaining > 0 ? remaining + ' 秒后重发' : busy === 'send' ? '发送中…' : challenge ? '重新获取' : '获取验证码'}
      </button>}
    </div>
    {error ? <p className="ac-message ac-error" role="alert">{error}</p> : !test && challenge && <p className="ac-message" role="status">
      {tick ? '验证码已发送，请查看邮件。' : '验证码已过期，请重新获取。'}
      {localMail && tick && <a href="http://127.0.0.1:58025/" target="_blank" rel="noreferrer">打开本地邮箱<ArrowUpRight size={14} /></a>}
    </p>}
    <button type="submit" disabled={!!busy} className="btn primary ac-submit">
      {busy === 'login' && <LoaderCircle className="ac-spin" size={16} />}{busy === 'login' ? '登录中…' : '登录'}
    </button>
  </form>
}

function ProfileCard({ onChange, onClose }: Omit<Props, 'mode'>) {
  const [profile, setProfile] = useState<Profile>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const token = getAuth()?.token
  useEffect(() => {
    const controller = new AbortController()
    setProfile(undefined)
    setError('')
    api<Profile>('/me', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted && getAuth()?.token === token) setProfile(data) })
      .catch(err => { if (!controller.signal.aborted) setError(message(err)) })
    return () => controller.abort()
  }, [reload, token])

  async function logout() {
    setBusy(true)
    setError('')
    try {
      await api('/auth/sessions/current', { method: 'DELETE' })
      if (getAuth()?.token !== token) return
      setAuth(null)
      onChange()
      onClose()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return <div className="ac-profile">
    {profile ? <>
      <div className="ac-person">
        <div className="ac-avatar">{profile.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : <UserRound size={26} />}</div>
        <div><strong>{profile.nickname}</strong><span>{profile.isTestAccount ? '测试账号' : '学生账号'}</span></div>
      </div>
      <dl>
        <dt>账号编号</dt><dd>{profile.accountCode}</dd>
        <dt>邮箱</dt><dd>{profile.email || '未绑定'}</dd>
        <dt>微信</dt><dd>{profile.wechatBound ? '已绑定' : '未绑定'}</dd>
        <dt>注册日期</dt><dd>{new Date(profile.registeredAt).toLocaleDateString('zh-CN')}</dd>
      </dl>
    </> : !error && <p className="ac-subtle" role="status">正在读取资料…</p>}
    {error && <p className="ac-message ac-error" role="alert">{error} {!profile && <button type="button" onClick={() => setReload(v => v + 1)}>重试</button>}</p>}
    <button type="button" onClick={logout} disabled={busy} className="btn ac-logout"><LogOut size={16} />{busy ? '正在退出…' : '退出登录'}</button>
  </div>
}

export default function Account({ mode, onClose, onChange }: Props) {
  const title = { login: '邮箱登录', profile: '账号资料', settings: '答题偏好' }[mode]
  return <Modal title={title} onClose={onClose} width={mode === 'settings' ? 530 : 430}>
    {mode === 'settings' ? <Settings key={getAuth()?.userId ?? 'guest'} /> : mode === 'login' ?
      <Login onChange={onChange} onClose={onClose} /> :
      <ProfileCard onChange={onChange} onClose={onClose} />}
  </Modal>
}
