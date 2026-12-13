import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, getAuth, setAuth } from '../api'
import { isTest, login, readChallenge, sendChallenge } from './auth'

vi.mock('../api', () => ({ api: vi.fn(), getAuth: vi.fn(), setAuth: vi.fn(), deviceId: () => 'example-device' }))
const request = vi.mocked(api)
const email = 'reader@example.invalid'
const testEmail = 'QANDATEST007@qanda.mail'
const sent = { id: 'example-id', expiresAt: new Date(Date.now() + 300000).toISOString(), resendAfterSeconds: 60 }
const signal = new AbortController().signal

beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  })
  vi.mocked(getAuth).mockReturnValue(null)
})
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals() })

describe('学生身份验证', () => {
  it('普通邮箱需要未过期的验证码，账号资料加载后才保存会话', async () => {
    await expect(login(email, '123456', null, signal)).rejects.toThrow('请先获取')
    expect(request).not.toHaveBeenCalled()
    request.mockResolvedValueOnce(sent)
    await sendChallenge(email, signal)
    const challenge = readChallenge(email.toUpperCase())
    expect(challenge?.id).toBe(sent.id)
    expect(readChallenge('other@example.invalid')).toBeNull()
    expect(request).toHaveBeenCalledWith('/auth/email-challenges', expect.objectContaining({
      body: { email, purpose: 'LOGIN' }, guest: true,
    }))
    request.mockResolvedValueOnce({ accessToken: 'sample' }).mockResolvedValueOnce({ id: 'student' })
    await login(email, '003456', challenge, signal)
    expect(request).toHaveBeenCalledWith('/auth/email-code-sessions', expect.objectContaining({
      body: { challengeId: sent.id, code: '003456', deviceId: 'example-device' },
    }))
    expect(request).toHaveBeenCalledWith('/me', expect.objectContaining({ headers: { Authorization: 'Bearer sample' } }))
    expect(setAuth).toHaveBeenCalledWith({ token: 'sample', userId: 'student' })
    expect(readChallenge(email)).toBeNull()
  })

  it('固定测试登录码只走测试账号接口，不发邮件', async () => {
    expect(isTest(testEmail.toLowerCase())).toBe(true)
    expect(isTest('qandatest@example.invalid')).toBe(false)
    await expect(sendChallenge(testEmail, signal)).rejects.toThrow('固定登录码')
    await expect(login(testEmail, '123456', null, signal)).rejects.toThrow('16 位')
    expect(request).not.toHaveBeenCalled()
    request.mockResolvedValueOnce({ accessToken: 'example' }).mockResolvedValueOnce({ id: 'test' })
    await login(testEmail, '0123456789ABCdef', null, signal)
    expect(request).toHaveBeenCalledWith('/auth/sessions', expect.objectContaining({
      body: { email: testEmail, password: '0123456789ABCdef', deviceId: 'example-device' },
    }))
  })

  it('会话加载失败或账号已变化时不保留凭据', async () => {
    request.mockResolvedValueOnce({ accessToken: 'example' }).mockRejectedValueOnce(new Error('网络中断'))
    await expect(login(testEmail, '0123456789ABCdef', null, signal)).rejects.toThrow('网络中断')
    request.mockResolvedValueOnce({ accessToken: 'example' })
    const late = login(testEmail, '0123456789ABCdef', null, signal)
    vi.mocked(getAuth).mockReturnValue({ token: 'new', userId: 'other' })
    expect(await late).toBe(false)
    expect(setAuth).not.toHaveBeenCalled()
  })
})
