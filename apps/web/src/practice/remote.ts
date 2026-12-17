import { api, ApiError, deviceId, getAuth } from '../api'
import type { Progress, Snapshot, Writer } from './model'
import { progress } from './model'
import type { PracticeOptions, ScopePreview, SessionState, Summary } from './types'

export const path = (id: string) => '/practice/sessions/' + encodeURIComponent(id)
export const owner = () => getAuth()?.userId ?? ''
export function ensureOwner(user: string) {
  if (user !== owner()) throw new Error('账号已切换，请重新打开练习')
}

function scope(o: PracticeOptions) {
  const count = o.count === 'ALL' ? 1000 : o.count ?? o.questionIds?.length ?? 20
  if (!Number.isInteger(count) || count < 1 || count > 1000) throw new Error('每次练习支持 1 到 1000 题')
  if (!o.questionBankId) throw new Error('请选择题库')
  const random = o.mode === 'test' || (o.mode !== 'view' && o.order === 'random')
  const selectionKind = o.selectionKind ?? 'NORMAL'
  if (!owner() && selectionKind !== 'NORMAL') throw new Error('请先登录后练习错题或收藏')
  return {
    questionBankId: o.questionBankId, questionBankIds: o.questionBankIds ?? [],
    chapterIds: o.chapterIds ?? [], questionIds: o.questionIds ?? [],
    count, selectionKind, collectionChip: o.collectionChip || 'all',
    order: random ? 'RANDOM' : 'SEQUENTIAL', completeFirstGroup: selectionKind === 'NORMAL',
  }
}
// 随机题组大小不一，同一范围的配置预览和正式开始必须用同一次抽题。
let estimated: { key: string; promise: Promise<ScopePreview> } | undefined
export async function preview(o: PracticeOptions) {
  const body = scope(o)
  const promise = api<ScopePreview>('/practice/scope-preview', { method: 'POST', body })
  estimated = { key: JSON.stringify([owner(), body]), promise }
  try { return await promise }
  catch (error) {
    if (estimated?.promise === promise) estimated = undefined
    throw error
  }
}

async function createBody(o: PracticeOptions) {
  const draft = scope(o)
  const key = JSON.stringify([owner(), draft])
  const current = estimated?.key === key ? estimated.promise : api<ScopePreview>('/practice/scope-preview', { method: 'POST', body: draft })
  estimated = undefined
  const selected = await current
  if (o.count === 'ALL' && selected.availableCount > 1000) throw new Error('每次最多 1000 题，请缩小练习范围')
  if (!selected.selectedCount) throw new Error('当前范围暂无可练习的题目')
  const mode = o.mode === 'test' || o.mode === 'view' ? o.mode : draft.order === 'RANDOM' ? 'practice' : 'order'
  const duration = mode === 'view' ? 0 : o.duration ?? 0
  if (!Number.isInteger(duration) || duration < 0 || duration > 1440) throw new Error('答题时间应为 0 至 1440 的整数分钟')
  return {
    scope: { ...draft, questionIds: selected.selectedQuestionIds, count: selected.selectedCount, order: 'SEQUENTIAL' },
    mode, feedback: mode === 'test' ? 'AFTER_FINISH' : mode === 'view' ? 'IMMEDIATE' : o.feedback ?? 'IMMEDIATE',
    expectedContentVersion: selected.contentVersion, expectedContentVersions: selected.contentVersions,
    timeLimitSeconds: duration ? duration * 60 : null,
  }
}

export async function createSnapshot(o: PracticeOptions, user: string): Promise<Snapshot> {
  const storageKey = 'qanda.web.start.' + user
  const route = JSON.stringify(o)
  if (!user) return api('/practice/trial-snapshots', { method: 'POST', body: await createBody(o), guest: true })
  const previous = JSON.parse(localStorage.getItem(storageKey) || 'null')
  const intent = previous?.route === route ? previous : {
    key: crypto.randomUUID(), route, body: { ...await createBody(o), deviceId: deviceId() },
  }
  ensureOwner(user)
  localStorage.setItem(storageKey, JSON.stringify(intent))
  try {
    const result = await api<Snapshot>('/practice/sessions', { method: 'POST', key: intent.key, body: intent.body })
    localStorage.removeItem(storageKey)
    return result
  } catch (e) {
    if (e instanceof ApiError && [400, 404, 409, 422].includes(e.status)) localStorage.removeItem(storageKey)
    throw e
  }
}

type WriterState = {
  status: string; writer: Writer; draining: boolean
  transfer?: { state: string; requestId: string }
}
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
export function writerState(id: string) {
  return api<WriterState>(path(id) + '/writer-state?deviceId=' + deviceId())
}
export async function fetchSnapshot(id: string, user: string) {
  let state = await writerState(id)
  if (state.status === 'SUBMITTED') return null
  if (state.status !== 'IN_PROGRESS') throw new Error('这场练习已结束')
  if (state.writer.deviceId !== deviceId()) {
    const key = state.transfer?.state === 'WAITING' ? state.transfer.requestId : crypto.randomUUID()
    if (key !== state.transfer?.requestId) {
      ensureOwner(user)
      await api(path(id) + '/claim-writer', { method: 'POST', key, body: { expectedEpoch: state.writer.epoch, deviceId: deviceId() } })
    }
    const deadline = Date.now() + 60000
    while (true) {
      ensureOwner(user)
      state = await writerState(id)
      if (state.status === 'SUBMITTED') return null
      if (state.transfer?.requestId !== key) throw new Error('练习已由其他设备接续')
      if (state.transfer.state === 'READY' && state.writer.deviceId === deviceId()) break
      if (state.transfer.state !== 'WAITING' || Date.now() >= deadline) throw new Error('原设备仍在保存进度，请稍后继续')
      await wait(1600)
    }
  }
  ensureOwner(user)
  if (!state.writer.writerToken || state.draining) throw new Error('答题设备正在切换，请稍后重试')
  return api<Snapshot>(path(id) + '/snapshot?deviceId=' + deviceId(), { headers: { 'X-Practice-Writer': state.writer.writerToken } })
}

interface Command {
  key: string
  body: Progress & {
    expectedVersion: number; clientSequence: number; kind: 'SAVE' | 'FINISH'
    clientResult?: Summary; submittedAt?: string
  }
}
interface Receipt {
  state: string
  acknowledgement?: { writer: Writer; version: number; acknowledgedSequence: number }
  resultId?: string
  failure?: { message: string }
  pollAfterMs?: number
}
interface Draft {
  progress: Progress
  sequence: number
  pending?: Command
  finishAt?: string
}

export class Sync {
  private readonly storageKey: string
  private pending?: Command
  private draft?: Draft
  private sending = Promise.resolve()
  private dirty = false
  private acknowledged = new Map<string, string>()
  private readonly base: string
  private readonly user = owner()
  private writer: Writer

  constructor(private id: string, writer: Writer) {
    this.writer = writer
    this.base = path(id)
    // 写入权变更时，旧设备的未确认草稿与新代次隔离。
    this.storageKey = ['qanda.web.draft', this.user, id, writer.epoch].join('.')
    const local: Draft | null = JSON.parse(localStorage.getItem(this.storageKey) || 'null')
    if (local && Math.max(local.sequence, local.pending?.body.clientSequence ?? 0) >= writer.acknowledgedSequence) {
      this.draft = local
      if (local.pending && local.pending.body.clientSequence > writer.acknowledgedSequence) this.pending = local.pending
      this.dirty = true
    }
  }

  restored() { return this.draft }

  save(s: SessionState, finishAt?: string) {
    ensureOwner(this.user)
    this.draft = { progress: progress(s), sequence: this.writer.acknowledgedSequence, finishAt, pending: this.pending }
    this.dirty = true
    this.persist()
  }

  private persist() {
    if (!this.draft) return
    this.draft.pending = this.pending
    this.draft.sequence = this.writer.acknowledgedSequence
    localStorage.setItem(this.storageKey, JSON.stringify(this.draft))
  }

  async verify() {
    ensureOwner(this.user)
    const current = await writerState(this.id)
    if (current.writer.writerToken !== this.writer.writerToken || current.writer.epoch !== this.writer.epoch ||
      current.draining || current.status !== 'IN_PROGRESS') {
      throw new Error('练习已结束或在其他设备上继续，请返回练习记录')
    }
    if (current.writer.acknowledgedSequence > Math.max(this.writer.acknowledgedSequence, this.pending?.body.clientSequence ?? 0)) {
      throw new Error('其他页面已更新答题进度，请重新打开练习')
    }
  }

  private async send(command: Command) {
    const { key, body } = command
    const url = this.base + '/sync-commands'
    ensureOwner(this.user)
    let receipt = await api<Receipt>(url, { method: 'POST', key, body: { ...body, writerToken: this.writer.writerToken } })
    const deadline = Date.now() + 30000
    while (receipt.state !== 'COMMITTED') {
      if (receipt.state === 'REJECTED' || receipt.state === 'DEAD_LETTER') throw new Error(receipt.failure?.message || '同步失败，已保留本机作答')
      if (Date.now() >= deadline) throw new Error('保存超时，已保留本机作答，请重试')
      await wait(receipt.pollAfterMs || 500)
      ensureOwner(this.user)
      receipt = await api<Receipt>(url + '/' + key)
    }
    const ack = receipt.acknowledgement
    if (!ack?.writer || ack.acknowledgedSequence !== body.clientSequence || (body.kind === 'FINISH' && !receipt.resultId)) {
      throw new Error('未收到完整的保存回执，请重试')
    }
    this.writer = ack.writer
    for (const change of body.items) this.acknowledged.set(change.itemId, JSON.stringify(change))
    this.pending = undefined
    this.persist()
  }

  // 每个序号只有一个固定请求。收到回执后再发送中途合并的最新进度。
  flush(final?: Summary): Promise<void> {
    const run = () => this.drain(final)
    this.sending = this.sending.then(run, run)
    return this.sending
  }

  private async drain(final?: Summary) {
    if (this.pending) {
      const closed = this.pending.body.kind === 'FINISH'
      await this.send(this.pending)
      if (closed) return
    }
    const draft = this.draft
    if (!draft || (!final && (!this.dirty || draft.finishAt))) return
    const p = draft.progress
    const items = final ? p.items : p.items.filter(item => this.acknowledged.get(item.itemId) !== JSON.stringify(item))
    this.pending = {
      key: crypto.randomUUID(),
      body: {
        ...p, items, kind: final ? 'FINISH' : 'SAVE',
        expectedVersion: this.writer.version, clientSequence: this.writer.acknowledgedSequence + 1,
        clientResult: final, submittedAt: draft.finishAt,
      }
    }
    this.persist()
    this.dirty = false
    await this.send(this.pending)
  }

  async close(action: 'cancel' | 'release-writer') {
    await this.flush()
    ensureOwner(this.user)
    await api(this.base + '/' + action, {
      method: 'POST', body: { expectedVersion: this.writer.version, writerToken: this.writer.writerToken },
    })
    this.clear()
  }
  version() { return this.writer.version }
  clear() { localStorage.removeItem(this.storageKey) }
}
