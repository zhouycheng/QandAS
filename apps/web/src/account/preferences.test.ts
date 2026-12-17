import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, getAuth } from '../api'
import {
  addPreset, defaultPreset, fontPx, getPreferences, initialPreset, normalizePreset,
  refreshPreferences, resolveConflict, savePreferences, type Preferences,
} from './preferences'

vi.mock('../api', () => ({ api: vi.fn(), getAuth: vi.fn() }))
const request = vi.mocked(api)
const auth = vi.mocked(getAuth)
const identity = { userId: 'one', token: 'fixture' }

beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
  auth.mockReturnValue(null)
})
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals() })

describe('答题偏好', () => {
  it('游客设置与账号隔离，保留默认预设和五档字号', async () => {
    expect(Object.values(fontPx)).toEqual([14, 18, 20, 22, 24])
    expect(defaultPreset()).toEqual(initialPreset)
    await savePreferences({ fontSize: 'xlarge' })
    auth.mockReturnValue(identity)
    expect(getPreferences().fontSize).toBe('normal')
    auth.mockReturnValue(null)
    expect(getPreferences().fontSize).toBe('xlarge')
    expect(request).not.toHaveBeenCalled()
  })

  it('模拟考随机统一反馈，背题不限时，重复配置使用原预设', async () => {
    const mock = await addPreset({ ...initialPreset, mode: 'test', duration: 45 })
    expect(mock).toMatchObject({ feedback: 'AFTER_FINISH', order: 'random', duration: 45 })
    expect(await addPreset({ ...mock, name: '第二个名称' })).toEqual(mock)
    expect(getPreferences().practicePresets).toHaveLength(2)
    expect(normalizePreset({ ...mock, mode: 'view' })).toMatchObject({ feedback: 'IMMEDIATE', order: 'order', duration: 0 })
    await savePreferences({ defaultPracticePresetId: mock.id })
    expect(defaultPreset()).toEqual(mock)
    await expect(savePreferences({ practicePresets: [initialPreset] })).rejects.toThrow('更换默认预设')
    await expect(addPreset({ ...initialPreset, count: 1001 })).rejects.toThrow('题量')
    await expect(addPreset({ ...initialPreset, duration: 1441 })).rejects.toThrow('分钟')
  })

  it('收到回执前再次修改，后续保存使用已经确认的版本，保留小程序专属设置', async () => {
    auth.mockReturnValue(identity)
    const original = { ...getPreferences(), practiceStemPercent: 65, layoutMode: 'custom' as const }
    request.mockResolvedValueOnce({ version: 4, preferences: original })
    await refreshPreferences()
    request.mockImplementation(async (_, options) => {
      const body = options?.body as { expectedVersion: number; preferences: Preferences }
      return { version: body.expectedVersion + 1, preferences: body.preferences }
    })
    const a = savePreferences({ optionOutline: true })
    const b = savePreferences({ fontSize: 'large' })
    await Promise.all([a, b, refreshPreferences()])
    expect(request.mock.calls[1][1]?.body).toMatchObject({ expectedVersion: 4, preferences: { fontSize: 'normal', optionOutline: true } })
    expect(request.mock.calls[2][1]?.body).toMatchObject({ expectedVersion: 5, preferences: { fontSize: 'large', optionOutline: true, practiceStemPercent: 65, layoutMode: 'custom' } })
    expect(request.mock.calls[1][1]?.key).not.toBe(request.mock.calls[2][1]?.key)
  })

  it('网络中断后复用原幂等键，版本冲突可选择采用云端', async () => {
    auth.mockReturnValue(identity)
    const cloud = { ...getPreferences(), optionOutline: true }
    request.mockRejectedValueOnce(new Error('离线'))
    await savePreferences({ fontSize: 'large' })
    expect(getPreferences().fontSize).toBe('large')
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    request.mockRejectedValueOnce({ status: 409 }).mockResolvedValueOnce({ version: 2, preferences: cloud })
    await refreshPreferences()
    expect(request.mock.calls[0][1]?.key).toBe(request.mock.calls[1][1]?.key)
    expect(getPreferences().fontSize).toBe('large')
    await resolveConflict(false)
    expect(getPreferences()).toEqual(cloud)
  })

  it('其他账号迟到的云端响应不能写入当前用户', async () => {
    auth.mockReturnValue(identity)
    request.mockResolvedValueOnce({ version: 3, preferences: { ...getPreferences(), fontSize: 'small' } })
    const old = refreshPreferences()
    auth.mockReturnValue({ userId: 'two', token: 'other' })
    await old
    expect(getPreferences().fontSize).toBe('normal')
  })
})
