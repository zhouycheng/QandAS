import { inlineImageIds } from '@qanda/content-format'
import { getAuth } from '../api'
import { applyProgress, evaluate, getRules, initialState, progress, toRecord } from './model'
import type { Progress, Snapshot } from './model'
import type { PracticeOptions, PracticeRecord, SessionState } from './types'

const trialsKey = 'qanda.web.trials.v1'
interface Trial {
  record: PracticeRecord
  options: PracticeOptions
  progress: Progress
  submittedAt?: string
}

function trials(): Trial[] {
  const stored = JSON.parse(localStorage.getItem(trialsKey) || '[]')
  if (!Array.isArray(stored)) throw new Error('本机试答记录无法读取，请登录后继续')
  return stored
}
export function trialRecords() {
  return trials().map(t => t.record).filter(t => t.status !== 'CANCELLED').reverse()
}
export function remainingTrials() { return Math.max(0, 2 - trials().length) }
export function checkQuota() {
  if (!remainingTrials()) throw new Error('本机的两次试答已用完，登录后可继续练习')
}
export function saveTrial(s: SessionState, create = false) {
  const current = trials()
  const i = current.findIndex(t => t.record.id === s.id)
  if (i < 0 && !create) throw new Error('找不到本机试答记录')
  if (create) checkQuota()
  current[i < 0 ? current.length : i] = {
    record: toRecord(s), options: s.options, progress: progress(s), submittedAt: s.submittedAt,
  }
  localStorage.setItem(trialsKey, JSON.stringify(current))
}

// 只在设备保存不可导出的密钥和密文。同步的轻量索引不包含参考答案。
interface Sealed { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
function snapshotStore(id: string, value?: Sealed) {
  return new Promise<Sealed>((resolve, reject) => {
    const open = indexedDB.open('qanda.web.trials', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('snapshots')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('snapshots', value ? 'readwrite' : 'readonly')
      const store = tx.objectStore('snapshots')
      const read = value ? null : store.get(id)
      if (value) store.put(value, id)
      tx.oncomplete = () => {
        db.close()
        const data = value ?? read?.result
        if (data) resolve(data)
        else reject(new Error('本机试答内容已丢失'))
      }
      tx.onabort = () => { db.close(); reject(new Error('无法保存试答，请检查浏览器的存储空间')) }
    }
  })
}

export async function practiceAsset(id: string): Promise<Blob> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('图片地址无效')
  const token = getAuth()?.token
  const url = '/api/v1/files/' + id
  const cache = !token && typeof caches !== 'undefined' ? await caches.open('qanda.web.trialImages') : null
  const hit = await cache?.match(url)
  if (hit) return hit.blob()
  const response = await fetch(url, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/')) throw new Error('题目图片下载失败，请重试')
  if (token !== getAuth()?.token) throw new Error('账号已切换，请重新打开题目')
  if (cache) await cache.put(url, response.clone())
  return response.blob()
}

export async function addTrial(snapshot: Snapshot, state: SessionState) {
  const rules = getRules(snapshot)
  const images = new Set(snapshot.items.flatMap(({itemId, question: q}) => {
    const g = rules.get(itemId)!
    if (q.type === 'MARKDOWN') return [...(q.assetIds ?? []), ...inlineImageIds([q.stem], 'DOCUMENT')]
    return [
      ...(q.assetIds ?? []), ...(q.material?.assetIds ?? []),
      ...inlineImageIds([q.material?.passage], q.material?.contentFormat),
      ...inlineImageIds([q.stem, ...(q.options ?? []).map(o => o.content), g.referenceAnswer ?? '', g.explanation ?? '', ...(g.scoringPoints ?? [])], q.contentFormat),
    ]
  }))
  const queue = Array.from(images)
  await Promise.all(Array.from({ length: Math.min(queue.length, 4) }, async () => {
    while (queue.length) await practiceAsset(queue.pop()!)
  }))
  if (!crypto.subtle || typeof indexedDB === 'undefined') throw new Error('请在支持安全存储的浏览器中打开 HTTPS 或本机页面')
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(snapshot)))
  await snapshotStore(snapshot.id, { key, iv, data })
  if (getAuth()) throw new Error('账号已切换，请重新开始练习')
  // 下载、加密、持久化成功后，在同一个存储写入中登记记录和额度。
  saveTrial(state, true)
}

export async function readTrial(id: string) {
  const entry = trials().find(t => t.record.id === id)
  if (!entry) throw new Error('本机没有该场试答，请登录原账号查看')
  const {key, iv, data} = await snapshotStore(id)
  const raw = await crypto.subtle.decrypt({name: 'AES-GCM', iv}, key, data)
  const snapshot: Snapshot = JSON.parse(new TextDecoder().decode(raw))
  const rules = getRules(snapshot)
  const state = applyProgress(initialState(snapshot, true, entry.options), entry.progress, rules)
  state.status = entry.record.status
  if (state.status === 'SUBMITTED') Object.assign(state, evaluate(state, rules), { submittedAt: entry.submittedAt })
  return { state, rules }
}
