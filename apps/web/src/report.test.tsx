// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { summary } from 'virtual:practice-core'
import { initialState } from './practice/model'
import type { Assessment, Item, Outcome } from './practice'
import { Report } from './Report'

afterEach(cleanup)

function item(position: number, stem: string, type: 'TRUE_FALSE' | 'SHORT_ANSWER', outcome: Outcome,
  selfAssessment: Assessment | null = null): Item {
  return {
    itemId: 'item' + position, position, marked: false, revealed: true, outcome, selfAssessment,
    confirmed: outcome !== 'UNANSWERED',
    answer: outcome === 'UNANSWERED' ? null : type === 'SHORT_ANSWER' ? { text: '我的答案' } : { value: true },
    question: {
      id: 'q' + position, revisionId: 'rev' + position, questionBankId: 'bank', type, stem,
      revision: 1, version: 1, status: 'ACTIVE', options: [], assetIds: [], blankCount: 0,
      contentFormat: 'PLAIN_TEXT', presentation: 'STANDARD',
    },
  }
}

function showReport(items: Item[], guest = false) {
  const state = initialState({
    id: 'report', status: 'SUBMITTED', questionBankId: 'bank', createdAt: '2026-01-01T00:00:00Z',
    feedback: 'AFTER_FINISH', items,
    configuration: { mode: 'test', order: 'RANDOM', count: items.length, timeLimitSeconds: null },
  }, guest)
  state.summary = summary(items, items)
  const actions = { go: vi.fn(), practice: vi.fn(), records: vi.fn(), exit: vi.fn() }
  render(<Report state={state} {...actions}/>)
  return actions
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

it('客观题得分包含未答题，正确率只按已答题统计，简答题单独计数', () => {
  const { go } = showReport([
    item(0, '条件判断', 'TRUE_FALSE', 'CORRECT'),
    ...Array.from({ length: 5 }, (_, i) => item(i + 1, '整数运算', 'TRUE_FALSE', 'WRONG')),
    item(6, '取余', 'TRUE_FALSE', 'UNANSWERED'),
    item(7, '除法', 'TRUE_FALSE', 'UNANSWERED'),
    item(8, '解释变量', 'SHORT_ANSWER', 'UNANSWERED'),
    item(9, '解释表达式', 'SHORT_ANSWER', 'UNANSWERED'),
  ])
  expect(screen.getByRole('img', { name: /客观题得分 13 分/ })).toBeTruthy()
  expect(screen.getByText('17%')).toBeTruthy()
  expect(screen.getByText('已答 0 / 2 题')).toBeTruthy()
  expect(screen.queryByRole('button', { name: '去自评' })).toBeNull()
  click('查看解析')
  expect(go).toHaveBeenCalledWith(0)
})

it('报告题号与错题列表按原卷位置跳转，收起后隐藏错题内容', () => {
  const { go } = showReport([
    item(0, '整数支持加法', 'TRUE_FALSE', 'CORRECT'),
    item(1, '字符串可以原地修改', 'TRUE_FALSE', 'WRONG'),
    item(2, '解释局部变量', 'SHORT_ANSWER', 'SELF_RATED'),
    item(3, '说明函数返回值的作用', 'SHORT_ANSWER', 'SELF_RATED', 'WRONG'),
  ])
  click(/第 2 题.*答错/)
  expect(go).toHaveBeenLastCalledWith(1)
  click('查看错题')
  expect(screen.queryByText(/整数支持加法|解释局部变量/)).toBeNull()
  click(/说明函数返回值的作用/)
  expect(go).toHaveBeenLastCalledWith(3)
  click('收起错题')
  expect(screen.queryByText(/说明函数返回值的作用/)).toBeNull()
})

it('纯简答报告不展示客观题得分，去自评跳过未答和已评的题', () => {
  const { go } = showReport([
    item(0, '说明作用域', 'SHORT_ANSWER', 'UNANSWERED'),
    item(1, '说明列表的用途', 'SHORT_ANSWER', 'SELF_RATED', 'CORRECT'),
    item(2, '解释元组', 'SHORT_ANSWER', 'SELF_RATED'),
  ])
  expect(screen.queryByText(/客观题得分|正确率/)).toBeNull()
  click('去自评')
  expect(go).toHaveBeenCalledWith(2)
  expect(screen.queryByRole('button', { name: '查看错题' })).toBeNull()
})

it('游客可以从错题跳转解析，但无法发起错题重练', () => {
  const { go } = showReport([item(0, '列表不可变', 'TRUE_FALSE', 'WRONG')], true)
  expect(screen.queryByRole('button', { name: /错题重练/ })).toBeNull()
  click('查看错题')
  click(/列表不可变/)
  expect(go).toHaveBeenCalledWith(0)
})
