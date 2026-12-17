// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Catalog } from './Catalog'
import type { Bank } from './types'

const flat = {id:'flat', subjectId:'py', name:'第一章 变量与表达式', activeQuestionCount:10, chapterCount:0}
const book = {id:'book', subjectId:'py', name:'数媒 Python 测试题库', activeQuestionCount:20, chapterCount:2}
const subject = {id:'py', name:'Python 语言程序设计', questionCount:30, bankCount:2}
const page = (items:unknown[]) => Response.json({items, total:items.length, page:1, pageSize:100})

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

async function renderCatalog(banks: Bank[]) {
  const configure = vi.fn()
  const requests: string[] = []
  vi.stubGlobal('fetch', async (url:string) => {
    const path = new URL(url, location.href).pathname
    if (path === '/api/v1/subjects') return page([subject])
    if (path === '/api/v1/question-banks') return page(banks)
    requests.push(path)
    if (path === '/api/v1/question-banks/book/chapters') return Response.json([
      {id:'pixels', name:'图像与像素', questionCount:8},
      {id:'animation', name:'动画与循环', questionCount:12},
    ])
    return Response.json([], {status:404})
  })
  render(<Catalog loggedIn={false} selection={{id:subject.id, filters:{}}} configure={configure}
    onSelect={vi.fn()} onSettings={vi.fn()} onResume={vi.fn()}/>)
  await screen.findByText(banks[0].name)
  return {configure, requests}
}

it('无章节题库没有展开入口，点击名称直接配置本库，联合练习仍包含所有题库', async () => {
  const {configure, requests} = await renderCatalog([flat, book])
  const name = screen.getByText(flat.name)
  expect(name.closest('button')!.hasAttribute('aria-expanded')).toBe(false)
  fireEvent.click(name)
  expect(configure.mock.calls[0][0]).toEqual({questionBankId:flat.id, title:flat.name, count:10})
  expect(requests).toEqual([])

  fireEvent.click(screen.getByRole('button',{name:'联合练习'}))
  expect(configure.mock.calls[1][0]).toMatchObject({questionBankIds:[flat.id,book.id], count:30})
})

it('多库目录默认收起，展开后可分别配置章节和整库练习', async () => {
  const {configure, requests} = await renderCatalog([book, flat])
  const name = screen.getByText(book.name)
  expect(name.closest('button')!.getAttribute('aria-expanded')).toBe('false')
  expect(requests).toEqual([])
  fireEvent.click(name)
  const chapter = await screen.findByText('图像与像素')
  expect(requests).toEqual(['/api/v1/question-banks/book/chapters'])
  expect(configure).not.toHaveBeenCalled()
  fireEvent.click(chapter)
  expect(configure.mock.calls[0][0]).toEqual({questionBankId:book.id, chapterIds:['pixels'], title:'图像与像素', count:8})
  fireEvent.click(screen.getByRole('button',{name:'整库练习'}))
  expect(configure.mock.calls[1][0]).toEqual({questionBankId:book.id, title:book.name, count:20})
  fireEvent.click(name)
  expect(screen.queryByText('图像与像素')).toBeNull()
})
