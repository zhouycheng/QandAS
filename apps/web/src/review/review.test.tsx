// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { api } from '../api'
import Review from './Review'
import { answerText, buildScope, duration } from './model'

vi.mock('../api', async importOriginal => ({
  ...await importOriginal<typeof import('../api')>(),
  api: vi.fn(),
}))

const facet = { subjectId: 'subject', subjectName: '数学', questionBankId: 'bank', questionBankName: '习题集' }
const row = { ...facet, questionId: 'test', stem: '零是偶数吗？', available: true, contentFormat: 'PLAIN_TEXT', type: 'TRUE_FALSE', wrongCount: 1 }
const record = { createdAt: '2025-11-23T00:00:00Z', questionCount: 8, durationSeconds: 30 }
const request = vi.mocked(api)
const props = { loggedIn: true, onResume: vi.fn(), onResult: vi.fn(), onPractice: vi.fn(), onLogin: vi.fn() }

afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks() })

it('游客访问错题和收藏时提示登录，不发送私有请求', () => {
  const view = render(<Review {...props} section="wrong" loggedIn={false}/>)
  fireEvent.click(screen.getByText('登录账号'))
  expect(props.onLogin).toHaveBeenCalledOnce()
  view.rerender(<Review {...props} section="favorites" loggedIn={false}/>)
  expect(screen.getByText('登录后查看收藏')).toBeTruthy()
  expect(request).not.toHaveBeenCalled()
})

it('进行中和已结束的记录分别指向继续和解析，已发出交卷命令时不允许再次答题', async () => {
  request.mockImplementation(async path => {
    if (path.startsWith('/me/statistics/days')) return []
    if (path.startsWith('/me/statistics')) return { objectiveAccuracy: null, durationSeconds: 3602, practiceCount: 1, answerAttemptCount: 5 }
    return { items: [
      { ...record, status: 'IN_PROGRESS', id: 'a' },
      { ...record, status: 'SUBMITTED', id: 'b', finishIntent: true },
      { ...record, status: 'IN_PROGRESS', id: 'c', finishIntent: true },
    ], page: 1, total: 3, pageSize: 8 }
  })
  render(<Review {...props} section="records"/>)
  fireEvent.click(await screen.findByText('继续答题'))
  fireEvent.click(screen.getByText('查看报告'))
  expect(props.onResume).toHaveBeenCalledWith('a')
  expect(props.onResult).toHaveBeenCalledWith('b')
  expect(screen.getByText('交卷中')).toBeTruthy()
  expect(screen.getByText('—')).toBeTruthy()
})

it('展开错题显示当前题干与解析，单题练习保留筛选范围', async () => {
  request.mockImplementation(async path => {
    if (path.startsWith('/me/question-collections/summary')) return { total: 1, facets: [facet] }
    if (path.startsWith('/me/wrong-questions')) return { items: [row], total: 1, pageSize: 10, page: 1 }
    if (path === '/questions/test?includeAnswers=true') return { ...row, options: [], assetIds: [], correctValue: true, explanation: '零能被二整除。' }
    throw Error(path)
  })
  render(<Review {...props} section="wrong"/>)
  fireEvent.click(await screen.findByText('零是偶数吗？'))
  expect(await screen.findByText('零能被二整除。')).toBeTruthy()
  expect(screen.getAllByText('零是偶数吗？')).toHaveLength(1)
  fireEvent.click(screen.getByText('单题练习'))
  expect(props.onPractice).toHaveBeenCalledWith(expect.objectContaining({
    questionBankId: 'bank', selectionKind: 'WRONG', questionIds: ['test'], count: 1,
  }))
})

it('取消收藏需确认，接口成功后同步刷新数量及列表', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  let saved = true
  request.mockImplementation(async (path, opts) => {
    if (path === '/me/favorites/test' && opts?.method === 'DELETE') { saved = false; return {} }
    if (path.startsWith('/me/question-collections/summary')) return { total: Number(saved), facets: saved ? [facet] : [] }
    return { items: saved ? [row] : [], total: Number(saved), pageSize: 10, page: 1 }
  })
  render(<Review {...props} section="favorites"/>)
  fireEvent.click(await screen.findByRole('button', { name: '取消收藏' }))
  expect(saved).toBe(true)
  fireEvent.click(within(screen.getByRole('dialog')).getByText('取消收藏'))
  expect(await screen.findByText('还没有收藏')).toBeTruthy()
  expect(saved).toBe(false)
})

it('跨题库练习只允许同科目，筛选条件及阅读小题范围可传给引擎', () => {
  const second = { ...facet, questionBankId: 'new' }
  expect(buildScope('WRONG', 'subjective', [facet, second, facet], 5)).toMatchObject({
    questionBankIds: ['bank', 'new'], collectionChip: 'subjective', selectionKind: 'WRONG', count: 5,
  })
  expect(buildScope('WRONG', 'all', [facet, { ...second, subjectId: 'other' }], 5)).toBeNull()
  expect(buildScope('FAVORITE', 'pending', [facet], 1, 'sub')).toMatchObject({ questionIds: ['sub'] })
})

it('正确显示否定答案、多选、多空匹配和时长', () => {
  expect(answerText({ correctValue: false })).toBe('错误')
  expect(answerText({ correctAnswer: ['A', 'C'] })).toBe('A、C')
  expect(answerText({ blanks: [{ answers: ['5', '五'] }, { answers: ['6'] }] })).toBe('（1）5 或 五　（2）6')
  expect(duration(125)).toBe('2分5秒')
  expect(duration(3600)).toBe('1小时')
})
