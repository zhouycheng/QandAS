import { api, deviceId, getAuth, setAuth } from '../api'

export type Profile = {
  id: string; nickname: string; accountCode: string; avatarUrl: string | null
  email: string | null; registeredAt: string; isTestAccount: boolean; wechatBound: boolean
}
export type Challenge = { id: string; expiresAt: string; resendAt: number }
type Issued = { id: string; expiresAt: string; resendAfterSeconds: number }

export const isTest = (value: string) => /^qandatest\d+@qanda\.mail$/i.test(value.trim())
const challengeKey = (email: string) => 'qanda.web.challenge.' + email.trim().toLowerCase()

export function readChallenge(email: string): Challenge | null {
  try {
    const raw = sessionStorage.getItem(challengeKey(email))
    const challenge = raw && JSON.parse(raw)
    if (challenge?.id && Date.parse(challenge.expiresAt) > Date.now()) return challenge
  } catch { /* The form can also keep a challenge in memory. */ }
  return null
}

export async function sendChallenge(address: string, signal: AbortSignal): Promise<Challenge> {
  const email = address.trim()
  if (isTest(email)) throw new Error('测试账号请使用管理员提供的固定登录码')
  const result = await api<Issued>('/auth/email-challenges', {
    method: 'POST', guest: true, body: { email, purpose: 'LOGIN' }, signal,
  })
  const sent = { id: result.id, expiresAt: result.expiresAt, resendAt: Date.now() + result.resendAfterSeconds * 1000 }
  if (!signal.aborted) {
    try { sessionStorage.setItem(challengeKey(email), JSON.stringify(sent)) } catch { /* memory only */ }
  }
  return sent
}

export async function login(address: string, code: string, challenge: Challenge | null, signal: AbortSignal) {
  const email = address.trim()
  const test = isTest(email)
  if (!test && (!challenge || Date.parse(challenge.expiresAt) <= Date.now())) {
    throw new Error(challenge ? '验证码已过期，请重新获取' : '请先获取邮箱验证码')
  }
  if (!(test ? /^[a-z0-9]{16}$/i : /^\d{6}$/).test(code)) {
    throw new Error(test ? '请输入 16 位测试登录码' : '请输入 6 位数字验证码')
  }
  const original = getAuth()?.token
  const active = () => !signal.aborted && original === getAuth()?.token
  const body = test ? { email, password: code, deviceId: deviceId() }
    : { challengeId: challenge?.id, code, deviceId: deviceId() }
  const { accessToken } = await api<{ accessToken: string }>(test ? '/auth/sessions' : '/auth/email-code-sessions', {
    method: 'POST', guest: true, body, signal,
  })
  if (!active()) return false
  if (!accessToken) throw new Error('没有收到登录凭证，请重试')
  const profile = await api<Profile>('/me', { headers: { Authorization: 'Bearer ' + accessToken }, guest: true, signal })
  if (!active()) return false
  if (!profile.id) throw new Error('无法读取账号资料，请重试')
  try { setAuth({ userId: profile.id, token: accessToken }) }
  catch { throw new Error('无法保存登录状态，请检查浏览器存储空间') }
  try { sessionStorage.removeItem(challengeKey(email)) } catch { /* expires automatically */ }
  return true
}
