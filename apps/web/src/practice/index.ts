import { api } from '../api'
import { ensureOwner, owner, path, createSnapshot, fetchSnapshot, Sync } from './remote'
import { getRules, initialState } from './model'
import type { Result, Snapshot } from './model'
import { checkQuota, addTrial, readTrial } from './trial'
import { PracticeSession } from './session'
import type { PracticeOptions, Session } from './types'

export type * from './types'
export { trialRecords, remainingTrials, practiceAsset } from './trial'
export { preview } from './remote'
export { hasAnswer } from './model'

// 同一浏览器下多个标签页共用登录设备 ID。服务端令牌无法区分它们，
// 用浏览器原生互斥锁防止同一场次同时生成两个相同的同步序号。
async function exclusive(id: string, open: (unlock?: () => void) => Promise<Session>): Promise<Session> {
  if (!navigator.locks) return open()
  const user = owner()
  return new Promise<Session>((resolve, reject) => {
    // 退出后立刻重开时，浏览器可能仍在释放上一把锁。
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 500)
    navigator.locks.request('qanda.web.practice.' + user + '.' + id, { signal: controller.signal }, async () => {
      clearTimeout(timer)
      ensureOwner(user)
      let release!: () => void
      const done = new Promise<void>(end => { release = end })
      const session = await open(release)
      resolve(session)
      if (session.getState().status === 'IN_PROGRESS') await done
    }).catch(error => {
      clearTimeout(timer)
      reject(controller.signal.aborted ? new Error('本场练习已在其他标签页打开，请先退出那里的练习') : error)
    })
  })
}

function online(snapshot: Snapshot, options?: PracticeOptions, unlock?: () => void) {
  if (!snapshot.writer?.writerToken) throw new Error('暂时无法继续，请重新打开练习')
  const rules = getRules(snapshot)
  return new PracticeSession(initialState(snapshot, false, options), rules, snapshot.version, new Sync(snapshot.id, snapshot.writer), unlock)
}

const pending = new Map<string, Promise<Session>>()
export function create(options: PracticeOptions) {
  const user = owner()
  const key = JSON.stringify([user, options])
  const existing = pending.get(key)
  if (existing) return existing
  const operation = start(options, user).finally(() => { pending.delete(key) })
  pending.set(key, operation)
  return operation
}

async function start(options: PracticeOptions, user: string): Promise<Session> {
  if (!user) checkQuota()
  const snapshot = await createSnapshot(options, user)
  ensureOwner(user)
  return exclusive(snapshot.id, async unlock => {
    if (user) return online(snapshot, options, unlock)
    const initial = initialState(snapshot, true, options)
    await addTrial(snapshot, initial)
    return new PracticeSession(initial, getRules(snapshot), undefined, undefined, unlock)
  })
}

async function local(id: string, unlock?: () => void) {
  const { state, rules } = await readTrial(id)
  ensureOwner('')
  return new PracticeSession(state, rules, undefined, undefined, unlock)
}

export async function resume(id: string): Promise<Session> {
  const user = owner()
  return exclusive(id, async unlock => {
    if (!user) return local(id, unlock)
    const snapshot = await fetchSnapshot(id, user)
    ensureOwner(user)
    return snapshot ? online(snapshot, undefined, unlock) : getResult(id)
  })
}

export async function getResult(id: string): Promise<Session> {
  const user = owner()
  if (!user) return resume(id)
  const [metadata, result] = await Promise.all([
    api<Snapshot>(path(id)), api<Result>(path(id) + '/result'),
  ])
  ensureOwner(user)
  const initial = initialState({ ...metadata, status: 'SUBMITTED', items: result.items }, false)
  const { totalCount, answeredCount, objective, shortAnswer, durationSeconds, submittedAt } = result
  return new PracticeSession({
    ...initial, summary: { totalCount, answeredCount, objective, shortAnswer }, durationSeconds, submittedAt,
  }, new Map(), result.version)
}
