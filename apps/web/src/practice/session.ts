import { api, observeAuth } from '../api'
import { applyProgress, evaluate, hasAnswer, isComplete, normalizeAnswer, rate, reveal } from './model'
import type { Result } from './model'
import { ensureOwner, owner, path, Sync } from './remote'
import { saveTrial } from './trial'
import type { Answer, Assessment, Grading, Item, Session, SessionState } from './types'

const message = (e: unknown) => e instanceof Error ? e.message : '本机保存失败，请重试'

export class PracticeSession implements Session {
  private state: SessionState
  private readonly user = owner()
  private readonly listeners = new Set<() => void>()
  private readonly cleanups: (() => void)[] = []
  private closed = false
  private tickAt = performance.now()
  private lastCheck = 0
  private timer?: ReturnType<typeof setTimeout>
  private working?: Promise<void>
  private leaving = false
  private checking = false
  private finishAt?: string
  private assessment = Promise.resolve()

  constructor(
    initial: SessionState,
    private readonly rules: Map<string, Grading>,
    private version = 1,
    private readonly sync?: Sync,
    unlock?: () => void,
  ) {
    const draft = sync?.restored()
    this.state = draft ? applyProgress(initial, draft.progress, rules) : initial
    if (initial.status !== 'IN_PROGRESS') return
    if (unlock) this.cleanups.push(unlock)
    const tick = setInterval(() => this.updateClock(), 500)
    this.cleanups.push(() => clearInterval(tick), observeAuth(() => {
      if (owner() !== this.user) {
        this.patch({ paused: true, error: '账号已切换，请重新打开练习' })
        this.dispose()
      }
    }))
    const hidden = () => {
      if (document.hidden) {
        this.updateClock()
        this.patch({ paused: true })
        if (!this.state.finishing) this.checkpoint()
      } else {
        this.retry().catch(() => {})
      }
    }
    const offline = () => this.fail(new Error('连接中断，已暂停答题'))
    const online = () => { if (!document.hidden) this.retry().catch(() => {}) }
    document.addEventListener('visibilitychange', hidden)
    this.cleanups.push(() => document.removeEventListener('visibilitychange', hidden))
    if (sync) {
      window.addEventListener('offline', offline)
      window.addEventListener('online', online)
      this.cleanups.push(() => window.removeEventListener('offline', offline), () => window.removeEventListener('online', online))
    }
    if (draft?.finishAt) {
      this.finishAt = draft.finishAt
      void this.finish().catch(() => {})
    } else if (document.hidden) hidden()
    else if (sync && !navigator.onLine) offline()
  }

  getState = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private patch(update: Partial<SessionState>) {
    this.state = { ...this.state, ...update }
    this.listeners.forEach(fn => fn())
  }
  private fail(error: unknown) {
    if (!this.closed && this.state.status === 'IN_PROGRESS') this.patch({ paused: true, error: message(error) })
  }
  private active() {
    return !this.closed && !this.leaving && !this.state.paused && !this.state.finishing &&
      this.state.status === 'IN_PROGRESS' && this.user === owner()
  }

  private updateClock() {
    if (!this.active()) return
    const now = performance.now()
    const seconds = Math.floor((now - this.tickAt) / 1000)
    if (seconds < 1) return
    this.tickAt += seconds * 1000
    const { durationSeconds, timeLimitSeconds } = this.state
    const total = Math.min(timeLimitSeconds ?? Infinity, durationSeconds + seconds)
    this.patch({ durationSeconds: total })
    if (timeLimitSeconds && total >= timeLimitSeconds) {
      void this.finish().catch(() => {})
      return
    }
    if (Math.floor(total / 15) !== Math.floor(durationSeconds / 15)) this.checkpoint()
    if (this.sync && !this.checking && now - this.lastCheck >= 10000) {
      this.lastCheck = now
      this.checking = true
      this.sync.verify().catch(e => {
        if (!this.state.finishing && !this.leaving) this.fail(e)
      }).finally(() => { this.checking = false })
    }
  }

  private save() {
    if (this.sync) this.sync.save(this.state)
    else saveTrial(this.state)
  }

  private checkpoint() {
    clearTimeout(this.timer)
    try {
      this.save()
      this.sync?.flush().catch(e => { if (!this.state.finishing) this.fail(e) })
    } catch (e) { this.fail(e) }
  }

  private changed() {
    try {
      this.save()
      if (this.sync) {
        clearTimeout(this.timer)
        this.timer = setTimeout(() => {
          this.sync!.flush().catch(e => { if (!this.state.finishing) this.fail(e) })
        }, 1100)
      }
    } catch (e) { this.fail(e) }
  }

  private replace(item: Item) {
    const items = this.state.items.slice()
    items[this.state.currentIndex] = item
    this.patch({ items, answeredCount: items.filter(isComplete).length })
    this.changed()
  }

  readDocument(itemId: string) {
    if (!this.active() || document.hidden) return
    const item = this.state.items[this.state.currentIndex]
    if (item.itemId !== itemId || item.question.type !== 'MARKDOWN' || isComplete(item)) return
    this.replace({ ...item, answer: null, confirmed: true, outcome: 'READ', selfAssessment: null })
  }

  answer(value: Answer | null) {
    if (!this.active() || this.state.mode === 'view') return
    const item = this.state.items[this.state.currentIndex]
    if (item.revealed) return
    const next = { ...item, answer: normalizeAnswer(item, value), confirmed: false, outcome: null }
    const instant = this.state.feedback === 'IMMEDIATE' &&
      (item.question.type === 'SINGLE_CHOICE' || item.question.type === 'TRUE_FALSE') && hasAnswer(next.answer)
    this.replace(instant ? reveal(next, this.rules.get(item.itemId)!) : next)
  }
  confirm() {
    if (!this.active() || this.state.feedback !== 'IMMEDIATE') return
    const item = this.state.items[this.state.currentIndex]
    if (item.revealed || item.question.type === 'SHORT_ANSWER' || !hasAnswer(item.answer)) return
    this.replace(reveal(item, this.rules.get(item.itemId)!))
  }
  mark() {
    if (!this.active()) return
    const item = this.state.items[this.state.currentIndex]
    this.replace({ ...item, marked: !item.marked })
  }
  go(index: number) {
    if (this.closed || !Number.isInteger(index) || index < 0 || index >= this.state.items.length) return
    if (this.state.status === 'SUBMITTED') this.patch({ currentIndex: index })
    else if (this.active() && index !== this.state.currentIndex) {
      this.patch({ currentIndex: index })
      this.changed()
    }
  }

  finish(): Promise<void> {
    if (this.working) return this.working
    if (this.closed || this.state.status !== 'IN_PROGRESS') return Promise.resolve()
    this.finishAt ??= new Date().toISOString()
    clearTimeout(this.timer)
    this.working = this.submit(this.finishAt).catch(e => { this.fail(e); throw e }).finally(() => { this.working = undefined })
    return this.working
  }
  private async submit(submittedAt: string) {
    ensureOwner(this.user)
    this.patch({ finishing: true, error: '' })
    if (this.state.mode === 'view') {
      if (this.sync) await this.sync.close('cancel')
      else saveTrial({ ...this.state, status: 'CANCELLED' })
      this.patch({ status: 'CANCELLED', finishing: false })
    } else {
      const result = evaluate(this.state, this.rules)
      const next: SessionState = { ...this.state, ...result, submittedAt, status: 'SUBMITTED', paused: false, finishing: false }
      if (this.sync) {
        this.sync.save(next, submittedAt)
        await this.sync.flush(result.summary)
        this.version = this.sync.version()
        this.sync.clear()
      } else saveTrial(next)
      ensureOwner(this.user)
      this.patch(next)
    }
    this.stop()
  }

  assess(itemId: string, value: Assessment) {
    this.assessment = this.assessment.catch(() => {}).then(async () => {
      ensureOwner(this.user)
      if (this.closed || this.state.status !== 'SUBMITTED' ||
        !this.state.items.some(item => item.itemId === itemId && item.outcome === 'SELF_RATED')) throw new Error('只能自评已作答的简答题')
      const result = rate(this.state.items, itemId, value)
      if (this.state.guest) saveTrial({ ...this.state, ...result })
      else {
        const response = await api<Result>(path(this.state.id) + '/items/' + encodeURIComponent(itemId) + '/self-assessment', {
          method: 'PUT', body: { assessment: value, expectedVersion: this.version },
        })
        this.version = response.version
      }
      this.patch(result)
    })
    return this.assessment
  }
  async retry() {
    if (this.closed || this.state.status !== 'IN_PROGRESS' || this.leaving) return
    if (this.finishAt) return this.finish()
    try {
      ensureOwner(this.user)
      if (this.sync) await this.sync.verify()
      this.save()
      await this.sync?.flush()
      this.tickAt = performance.now()
      this.patch({ paused: document.hidden, error: '' })
    } catch (e) { this.fail(e); throw e }
  }
  async leave() {
    if (this.closed || this.leaving) return
    this.leaving = true
    clearTimeout(this.timer)
    try {
      if (this.finishAt) await this.finish()
      else if (this.state.status === 'IN_PROGRESS') {
        this.save()
        await this.sync?.close('release-writer')
      }
      this.dispose()
    } catch (e) { this.leaving = false; this.fail(e); throw e }
  }
  private stop() {
    clearTimeout(this.timer)
    for (const fn of this.cleanups.splice(0)) fn()
  }
  dispose() {
    if (this.closed) return
    if (!this.leaving && this.active()) this.checkpoint()
    this.closed = true
    this.stop()
    this.listeners.clear()
  }
}
