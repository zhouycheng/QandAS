// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getPreferences } from './account/preferences'
import { Quiz } from './Quiz'
import { applyProgress, getRules, initialState, progress, type Snapshot } from './practice/model'
import { PracticeSession } from './practice/session'
import { saveTrial } from './practice/trial'
import type { Item } from './practice'

function entry(position: number, stem: string, type: 'MARKDOWN' | 'TRUE_FALSE' = 'MARKDOWN'): Item {
  return {
    itemId: 'i' + position, position, answer: null, confirmed: false, revealed: false,
    outcome: null, selfAssessment: null, marked: false,
    question: { id: 'q' + position, revisionId: 'r' + position, revision: 1, version: 1, questionBankId: 'b',
      type, stem, options: [], contentFormat: 'MARKDOWN', blankCount: 0, presentation: 'STANDARD', assetIds: [], status: 'ACTIVE' },
  }
}

let session: PracticeSession
function start(items: Item[], feedback: Snapshot['feedback'] = 'IMMEDIATE') {
  const snapshot: Snapshot = {
    id: 'trial', createdAt: new Date().toISOString(), questionBankId: 'b', feedback, items,
    configuration: { mode: 'order', order: 'SEQUENTIAL', count: items.length, timeLimitSeconds: null },
    offlineGrading: items.map(({itemId, question}) => question.type === 'MARKDOWN' ? {itemId} : {itemId, correctValue:true}),
  }
  const initial = initialState(snapshot, true)
  const rules = getRules(snapshot)
  saveTrial(initial, true)
  session = new PracticeSession(initial, rules)
  render(<Quiz session={session} prefs={getPreferences()} settings={vi.fn()} onExit={vi.fn()} onRecords={vi.fn()} practice={vi.fn()}/>)
  return {initial, rules}
}

beforeEach(() => {
  localStorage.clear()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
})
afterEach(() => { cleanup(); session?.dispose(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', {name}))

it.each(['IMMEDIATE','AFTER_FINISH'] as const)('混合练习 %s 只记录实际阅读的文档，恢复和回看保留进度，得分只看客观题', async feedback => {
  const {initial, rules} = start([entry(0,'第一篇'),entry(1,'第二篇'),entry(2,'判断题','TRUE_FALSE')], feedback)
  expect(session.getState().answeredCount).toBe(1)
  expect(screen.queryByRole('radio')).toBeNull()
  expect(screen.queryByText('未作答')).toBeNull()
  click('标记')
  const saved = progress(session.getState())
  expect(saved.items[0]).toMatchObject({answer:null, confirmed:true, marked:true, outcome:'READ', selfAssessment:null})
  expect(saved.items[1]).toMatchObject({answer:null, confirmed:false, outcome:null})
  expect(applyProgress(initial, saved, rules)).toMatchObject({answeredCount:1})
  click(/第 3 题/)
  fireEvent.click(screen.getByText('正确'))
  fireEvent.click(screen.getAllByRole('button', {name:'交卷'})[0])
  const modal = within(screen.getByRole('dialog'))
  expect(modal.getByText(/还有 1 篇文档未读/)).toBeTruthy()
  expect(modal.queryByText(/题未答/)).toBeNull()
  click('确认交卷')
  expect(await screen.findByText('已读 1 / 2 篇')).toBeTruthy()
  expect(session.getState().summary).toMatchObject({
    totalCount:3, answeredCount:2, objective:{count:1,score:100,correct:1}, shortAnswer:{count:0},
  })
  click('查看未读')
  expect(screen.getByText('第二篇')).toBeTruthy()
  expect(session.getState().items[1]).toMatchObject({confirmed:false, outcome:'UNANSWERED',answer:null})
  expect(screen.queryByText(/未作答|试题详解|正确答案|这道题掌握了吗/)).toBeNull()
})

it('纯文档可翻篇、结束阅读并回看，不显示答题控件、判分和自评', async () => {
  start([entry(0,'文档一'),entry(1,'文档二')])
  click('下一篇')
  expect(screen.getByText('文档二')).toBeTruthy()
  expect(session.getState().answeredCount).toBe(2)
  fireEvent.click(screen.getAllByRole('button', {name:'结束阅读'})[0])
  click('确认结束')
  expect(await screen.findByText('阅读报告')).toBeTruthy()
  expect(screen.getByText('已读 2 / 2 篇')).toBeTruthy()
  expect(screen.queryByText(/答错|未答|答对|自评|正确率|查看解析/)).toBeNull()
  expect(session.getState().summary?.objective.score).toBeNull()
  click('回看文档')
  expect(screen.getByText('文档一')).toBeTruthy()
})

it('文档显示格式化正文与内嵌图片，保留空位示例，局部锚点不改路由，屏蔽危险内容', async () => {
  const id = '7883ef68-ebe3-495a-8552-a63ba056a4b8'
  const fetchImage = vi.fn(async () => new Response('image', {headers:{'content-type':'image/png'}}))
  vi.stubGlobal('fetch', fetchImage)
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:picture' }
    static revokeObjectURL() {}
  })
  const source = [
    '# 知识点', '[定位](#示例)', '', '**重点** 与 {{1}}', '',
    '|名称|个数|', '|---|---:|', '|零|0|', '',
    '![图例](asset:' + id + ')', '![示例](https://example.org/test.png "插图")', '',
    '## 示例', '', '~~~js', 'const a = 1', '~~~', '',
    '<script>alert(1)</script>', '[恶意](javascript:alert(1))',
  ].join('\n')
  start([entry(0,source)])
  const body = within(screen.getByRole('article'))
  expect(body.getByRole('heading', {name:'知识点'})).toBeTruthy()
  expect(body.getByText('重点').tagName).toBe('STRONG')
  expect(body.getByText(/\{\{1\}\}/)).toBeTruthy()
  expect(body.queryByRole('textbox')).toBeNull()
  expect(body.getByRole('cell', {name:'0'}).style.textAlign).toBe('right')
  expect(body.getByText('复制')).toBeTruthy()
  expect(body.queryByRole('link', {name:'恶意'})).toBeNull()
  expect(document.querySelector('.q-document script')).toBeNull()
  const target = body.getByRole('heading', {name:'示例'})
  target.scrollIntoView = vi.fn()
  const hash = location.hash
  fireEvent.click(body.getByText('定位'))
  expect(target.scrollIntoView).toHaveBeenCalledOnce()
  expect(location.hash).toBe(hash)
  expect(body.getByAltText('示例').getAttribute('referrerpolicy')).toBe('no-referrer')
  expect((await body.findByAltText('图例')).getAttribute('src')).toBe('blob:picture')
  expect(fetchImage).toHaveBeenCalledTimes(1)
})

it('文档目录显示标题层级，跳转至同名标题的实际位置，切篇后不保留旧目录', () => {
  start([entry(0, '# 导言\n\n### **范围**\n\n~~~\n# 代码\n~~~\n\n#### 范围\n\n## 练习'),entry(1,'没有标题')])
  const target = screen.getAllByRole('heading', { name: '范围' })[1]
  target.scrollIntoView = vi.fn()
  const hash = location.hash
  click('文档目录')
  const menu = within(screen.getByRole('navigation', {name:'文档章节'}))
  const entries = menu.getAllByRole('button')
  expect(entries.map(el => el.textContent)).toEqual(['导言','范围','范围','练习'])
  expect(entries.map(el => el.style.paddingInlineStart)).toEqual(['12px','30px','48px','30px'])
  expect(entries[0].getAttribute('aria-current')).toBe('location')
  fireEvent.click(entries[2])
  expect(target.scrollIntoView).toHaveBeenCalledOnce()
  expect(document.activeElement).toBe(target)
  expect(location.hash).toBe(hash)
  expect(screen.queryByRole('dialog')).toBeNull()
  click('文档目录')
  expect(screen.getByRole('button', { current:'location' }).textContent).toBe('范围')
  click('关闭')
  click('下一篇')
  expect(screen.queryByRole('button', {name:'文档目录'})).toBeNull()
})
