import type { Page } from './types'

type Auth = { token: string; userId: string }
const AUTH_KEY = 'qanda.web.session.v1'
export function getAuth(): Auth | null {
  try {
    const auth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null')
    return auth?.token && auth?.userId ? auth : null
  } catch { return null }
}
export function setAuth(value: Auth | null) {
  if (value) localStorage.setItem(AUTH_KEY, JSON.stringify(value))
  else localStorage.removeItem(AUTH_KEY)
  window.dispatchEvent(new Event('authchange'))
}
export function deviceId(): string {
  const key = 'qanda.web.device'
  let id = localStorage.getItem(key)
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(key, id) }
  return id
}
export function observeAuth(callback: () => void) {
  function changed(event: StorageEvent) { if (event.key === AUTH_KEY || !event.key) callback() }
  window.addEventListener('authchange', callback)
  window.addEventListener('storage', changed)
  return () => {
    window.removeEventListener('authchange', callback)
    window.removeEventListener('storage', changed)
  }
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message) }
}
interface Options {
  method?: string
  key?: string
  guest?: boolean
  signal?: AbortSignal
  headers?: Record<string, string>
  keepalive?: boolean
  body?: unknown
}
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, guest, signal } = options
  const token = guest ? '' : getAuth()?.token
  const headers: Record<string, string> = {
    'X-Request-Id': crypto.randomUUID(), 'X-Qanda-Inline-Images': '1',
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...(method !== 'GET' ? { 'Idempotency-Key': options.key || crypto.randomUUID() } : {}),
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...options.headers,
  }
  const limit = AbortSignal.timeout(25000)
  let response: Response
  try {
    response = await fetch('/api/v1' + path, {
      method, headers, signal: signal ? AbortSignal.any([signal, limit]) : limit,
      body: JSON.stringify(body), keepalive: options.keepalive,
    })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ApiError(limit.aborted ? '请求超时，请重试' : '无法连接到服务器，请检查网络', 0, 'NETWORK')
  }
  const raw = await response.text()
  let data = null
  if (raw) {
    try { data = JSON.parse(raw) } catch {
      throw new ApiError('服务暂时不可用，请稍后重试', response.status, 'INVALID_RESPONSE')
    }
  }
  if (!guest && token !== getAuth()?.token) throw new ApiError('账号已切换，请重新操作', 401, 'ACCOUNT_CHANGED')
  if (!response.ok) {
    if (token && response.status === 401 && data?.code === 'UNAUTHENTICATED') setAuth(null)
    throw new ApiError(data?.message || '请求失败，请重试', response.status, data?.code || 'REQUEST_FAILED')
  }
  return data as T
}
export function query(path: string, params: Record<string, string | number | boolean | undefined>) {
  const values = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') values.set(key, String(value))
  return path + (values.size ? '?' + values : '')
}
export async function allPages<T>(path: string, params: Parameters<typeof query>[1], signal: AbortSignal) {
  const items: T[] = []
  for (let page = 1; ; page++) {
    const result = await api<Page<T>>(query(path, { ...params, page, pageSize: 100 }), { signal })
    items.push(...result.items)
    if (!result.items.length || items.length >= result.total) return items
  }
}
