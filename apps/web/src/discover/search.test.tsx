// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../api'
import Search from './Search'

vi.mock('../api', async original => ({
  ...await original<typeof import('../api')>(),
  api: vi.fn(),
}))
const request = vi.mocked(api)
const props = { filters: { grade: '2', collegeId: 'college', majorId: 'major' }, onClose: vi.fn(), onSubject: vi.fn(), onPractice: vi.fn() }
const base = { subjectId: 's', questionBankId: 'b', chapterId: 'c', summary: '' }
const hit = { ...base, id: 'q', kind: 'QUESTION', questionType: 'MULTIPLE_CHOICE', title: '选择正确的语句' }
const question = {
  ...hit, stem: '选择正确的语句', type: 'MULTIPLE_CHOICE', contentFormat: 'PLAIN_TEXT', assetIds: [],
  options: [{ key: 'A', content: '语句一' }, { key: 'B', content: '语句二' }],
  explanation: '隐藏解析', referenceAnswer: '隐藏参考答案', correctAnswer: ['A'],
}
function search(value: string) {
  const input = screen.getByRole('searchbox')
  fireEvent.change(input, { target: { value } })
  fireEvent.keyDown(input, { key: 'Enter' })
  return input
}
function page(items: unknown[]) {
  return { items, total: items.length, page: 1, pageSize: 10 }
}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  request.mockImplementation(async path => {
    if (path.startsWith('/subjects?')) return page([{ id: 's', name: '数学', questionCount: 6 }])
    if (path.startsWith('/search?')) return page([
      { ...base, id: 's', kind: 'SUBJECT', title: '计算机科学' },
      { ...base, id: 'b', kind: 'BANK', title: '代码阅读', chapterId: null },
      { ...base, id: 'c', kind: 'CHAPTER', title: '分支结构' },
      hit,
    ])
    if (path === '/questions/q') return { ...question, material: { passage: '阅读以下内容', assetIds: [], contentFormat: 'PLAIN_TEXT' } }
    if (path === '/question-banks/b/chapters') return [{ id: 'c', name: '分支结构', questionCount: 8 }]
    throw Error('未知请求 ' + path)
  })
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('自动聚焦，支持多选搜索范围、清空筛选以及当前分类', async () => {
  render(<Search {...props}/>)
  expect(document.activeElement).toBe(screen.getByRole('searchbox'))
  fireEvent.click(screen.getByText('章节'))
  fireEvent.click(screen.getByText('题库'))
  search('  if & else  ')
  await screen.findByText('分支结构')
  const params = new URL(request.mock.lastCall![0], location.href).searchParams
  expect(Object.fromEntries(params)).toMatchObject({ ...props.filters, keyword: 'if & else', kind: 'CHAPTER,BANK' })
  fireEvent.click(screen.getByRole('button', { name: '全部' }))
  expect(new URL(request.mock.lastCall![0], location.href).searchParams.has('kind')).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: '清空搜索' }))
  fireEvent.click(await screen.findByText('数学'))
  expect(props.onSubject).toHaveBeenCalledWith('s')
})

it('选择科目切换目录，题库与章节使用各自的练习范围', async () => {
  render(<Search {...props}/>)
  const input = search('内容')
  const first = await screen.findByRole('button', { name: /计算机科学/ })
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  expect(document.activeElement).toBe(first)
  fireEvent.click(first)
  expect(props.onSubject).toHaveBeenCalledWith('s')
  fireEvent.click(screen.getByText('代码阅读'))
  expect(props.onPractice).toHaveBeenCalledWith({ title: '代码阅读', questionBankId: 'b' })
  fireEvent.click(screen.getByText('分支结构'))
  expect(props.onPractice).toHaveBeenCalledWith({ title: '分支结构', questionBankId: 'b', chapterIds: ['c'] })
})

it('搜索结果可直接预览 Markdown 文档，保留文中的空位示例', async () => {
  const title = '# 语法 {{1}}'
  request.mockImplementation(async path => {
    if (path.startsWith('/search?')) return page([{ ...hit, questionType: 'MARKDOWN', title }])
    if (path === '/questions/q') return { ...question, type:'MARKDOWN', stem:title + '\n\n## 小结', contentFormat:'MARKDOWN', options:[] }
    if (path === '/question-banks/b/chapters') return [{ id:'c', name:'分支结构', questionCount:8 }]
    return page([])
  })
  render(<Search {...props}/>)
  search('语法')
  fireEvent.click(await screen.findByRole('button', { name: /Markdown 文档/ }))
  expect(await screen.findByRole('heading', { name: '语法 {{1}}' })).toBeTruthy()
  expect(screen.queryByText(/隐藏/)).toBeNull()
  const target = screen.getByRole('heading', { name: '小结' })
  const preview = target.closest<HTMLElement>('.find-preview')!
  const dialog = screen.getByRole('dialog')
  const toolbar = screen.getByRole('button', { name: '文档目录' })
  Object.defineProperty(toolbar.parentElement!, 'offsetHeight', { value: 46 })
  target.getBoundingClientRect = () => new DOMRect(0, 630, 250, 36)
  preview.getBoundingClientRect = () => new DOMRect(0, 120, 250, 300)
  target.scrollIntoView = vi.fn()
  fireEvent.click(toolbar)
  fireEvent.click(screen.getByRole('button', { name: '小结' }))
  expect(document.activeElement).toBe(target)
  expect(preview.scrollTop).toBe(630 - 120 - 46 - 12)
  expect(dialog.scrollTop).toBe(0)
  expect(target.scrollIntoView).not.toHaveBeenCalled()
  fireEvent.click(toolbar)
  fireEvent(screen.getByRole('dialog', { name: '文档目录' }), new Event('cancel', { cancelable: true }))
  expect(screen.getByRole('dialog')).toBe(dialog)
  fireEvent.click(screen.getByRole('button', { name: '回到文档顶部' }))
  expect(preview.scrollTop).toBe(0)
})

it('阅读小题仅预览材料与选项，重练按完整章节，返回仍保留原搜索状态', async () => {
  render(<Search {...props}/>)
  const input = search('内容')
  const button = await screen.findByRole('button', { name: /选择正确的语句/ })
  fireEvent.click(button)
  expect(await screen.findByText('阅读以下内容')).toBeTruthy()
  expect(screen.getByText('语句二')).toBeTruthy()
  expect(screen.queryByText(/隐藏/)).toBeNull()
  expect(request.mock.calls.some(([url]) => url.includes('includeAnswers'))).toBe(false)
  fireEvent.click(await screen.findByText('练习本章'))
  expect(props.onPractice).toHaveBeenCalledWith({ title: '分支结构', questionBankId: 'b', chapterIds: ['c'], count: 8 })
  fireEvent.click(screen.getByText('返回搜索结果'))
  expect((input as HTMLInputElement).value).toBe('内容')
  expect(document.activeElement).toBe(button)
})

it('输入法组词中不触发搜索，快速更换关键词时丢弃旧响应', async () => {
  let complete = (_: unknown) => {}
  request.mockImplementation(async path => {
    const term = new URL(path, location.href).searchParams.get('keyword')
    if (!term) return page([])
    if (term === '旧') return new Promise(resolve => { complete = resolve })
    return page([{ ...hit, title: '更新后的题目' }])
  })
  render(<Search {...props}/>)
  const input = screen.getByRole('searchbox')
  fireEvent.compositionStart(input)
  search('旧')
  expect(request.mock.calls.filter(([url]) => url.startsWith('/search?'))).toHaveLength(0)
  fireEvent.compositionEnd(input)
  fireEvent.keyDown(input, { key: 'Enter' })
  const signal = request.mock.lastCall?.[1]?.signal
  search('排序')
  expect(signal?.aborted).toBe(true)
  complete(page([{ ...hit, title: '旧题目' }]))
  await waitFor(() => expect(screen.getByText('更新后的题目')).toBeTruthy())
  expect(screen.queryByText('旧题目')).toBeNull()
})

it('预览阅读题组展示完整材料和全部小题，无章节时进入整库练习', async () => {
  request.mockImplementation(async path => {
    if (path === '/questions/q') return {
      ...question, type: 'READING', chapterId: null, stem: '算法分析', passage: '以下为程序片段。',
      subQuestions: [{ ...question, id: 'q1' }, { ...question, id: 'q2', type: 'TRUE_FALSE', stem: '循环能正常结束。' }],
    }
    if (path === '/question-banks/b') return { name: '程序设计', activeQuestionCount: 17 }
    return page([{ ...hit, questionType: 'READING', chapterId: null }])
  })
  render(<Search {...props}/>)
  search('分析')
  fireEvent.click(await screen.findByRole('button', { name: /选择正确的语句/ }))
  expect(await screen.findByText('以下为程序片段。')).toBeTruthy()
  expect(screen.getByText('语句一')).toBeTruthy()
  expect(screen.getByText('循环能正常结束。')).toBeTruthy()
  expect(screen.queryByText(/隐藏/)).toBeNull()
  fireEvent.click(await screen.findByText('整库练习'))
  expect(props.onPractice).toHaveBeenCalledWith({ title: '程序设计', questionBankId: 'b', count: 17 })
})
