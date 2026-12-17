import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, CircleX, Search as Magnifier } from 'lucide-react'
import { parseContent, plainText } from '@qanda/content-format'
import { api, query } from '../api'
import { Modal } from '../Modal'
import { questionNames } from '../QuestionBody'
import { Status, useResource } from '../useResource'
import type { Filters, Page, Scope, Subject } from '../types'
import type { Question } from '../practice'
import { Preview } from './Preview'
import './search.css'

interface SearchProps {
  filters: Filters
  onClose: () => void
  onSubject: (id: string) => void
  onPractice: (scope: Scope) => void
}
const categories = { SUBJECT: '科目', BANK: '题库', CHAPTER: '章节', QUESTION: '题目' }
type Kind = keyof typeof categories
type Hit = {
  id: string
  kind: Kind
  subjectId: string
  title: string
  summary: string
  questionBankId: string | null
  chapterId: string | null
  questionType: Question['type'] | null
}

function Highlight({ text, keyword }: { text: string; keyword: string }) {
  const start = text.toLowerCase().indexOf(keyword.toLowerCase())
  if (start < 0) return <>{text}</>
  const end = start + keyword.length
  return <>{text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}</>
}

function ResultLabel({ item, keyword }: { item: Hit; keyword: string }) {
  const isQuestion = item.kind === 'QUESTION'
  const excerpt = isQuestion && plainText(parseContent(item.summary || item.title, 'MARKDOWN'))
  const title = item.questionType === 'MARKDOWN' ? excerpt || '查看文档'
    : isQuestion ? (excerpt || '查看原题').replace(/\{\{\d+\}\}/g, '______') : item.title
  return <>
    <span className="find-type">{item.questionType ? questionNames[item.questionType] : categories[item.kind]}</span>
    <span className="find-label">
      <strong><Highlight text={title} keyword={keyword}/></strong>
      {!isQuestion && item.summary && <small><Highlight text={item.summary} keyword={keyword}/></small>}
    </span>
    <span className="find-action">{isQuestion ? '预览' : item.kind === 'SUBJECT' ? '进入' : '练习'}</span>
    <ChevronRight size={15}/>
  </>
}

function Suggestions({ filters, onSubject }: Pick<SearchProps, 'filters' | 'onSubject'>) {
  const url = query('/subjects', { ...filters, pageSize: 5 })
  const subjects = useResource(url, signal => api<Page<Subject>>(url, { signal }))
  if (!subjects.value) return <Status {...subjects}/>
  if (!subjects.value.items.length) return <p className="find-message">当前范围没有科目，请在题库页调整筛选。</p>
  return <section className="find-suggestions">
    <h3>按科目浏览</h3>
    {subjects.value.items.map(s => <button className="find-hit" key={s.id} onClick={() => onSubject(s.id)}>
      <span className="find-label">{s.name}</span>
      <span className="find-total">{s.questionCount} 题</span><ChevronRight size={15}/>
    </button>)}
  </section>
}

export default function Search({ filters, onClose, onSubject, onPractice }: SearchProps) {
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const [value, setValue] = useState('')
  const [composing, setComposing] = useState(false)
  const [submitted, setSubmitted] = useState('')
  const [kinds, setKinds] = useState<Kind[]>([])
  const [page, setPage] = useState(1)
  const [preview, setPreview] = useState('')
  const keyword = value.trim()
  const searching = keyword.length > 0 && !composing
  const url = searching && submitted === keyword ? query('/search', {
    ...filters, keyword, kind: kinds.join(','), page, pageSize: 10,
  }) : ''
  const matches = useResource(url, signal => api<Page<Hit>>(url, { signal }))
  const data = matches.value
  const hits = data?.items ?? []
  const pages = data ? Math.ceil(data.total / data.pageSize) : 0

  useEffect(() => {
    if (composing) return
    const id = window.setTimeout(() => setSubmitted(keyword), 200)
    return () => window.clearTimeout(id)
  }, [keyword, composing])
  useEffect(() => {
    if (preview) return
    const target = opener.current || input.current
    target?.focus()
    opener.current = null
  }, [preview])
  useEffect(() => { if (results.current) results.current.scrollTop = 0 }, [url])

  function change(text: string) {
    setValue(text)
    setPage(1)
  }
  function toggle(kind?: Kind) {
    setKinds(list => !kind ? [] : list.includes(kind) ? list.filter(k => k !== kind) : list.concat(kind))
    setPage(1)
  }
  function choose(item: Hit, button: HTMLButtonElement) {
    if (item.kind === 'SUBJECT') onSubject(item.subjectId)
    else if (item.kind === 'QUESTION') {
      opener.current = button
      setPreview(item.id)
    } else if (item.questionBankId) {
      onPractice({ title: item.title, questionBankId: item.questionBankId, ...(item.chapterId && { chapterIds: [item.chapterId] }) })
    }
  }
  function navigate(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || composing || event.altKey || event.metaKey || event.ctrlKey) return
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return
    const rows = Array.from(results.current?.querySelectorAll<HTMLButtonElement>('button.find-hit') ?? [])
    const active = rows.indexOf(event.target as HTMLButtonElement)
    if (active < 0 && event.target !== input.current) return
    if (event.key === 'Enter') {
      if (active >= 0 || !keyword) return
      event.preventDefault()
      if (rows[0]) rows[0].click()
      else setSubmitted(keyword)
      return
    }
    event.preventDefault()
    if (event.key === 'ArrowDown') rows[active + 1]?.focus()
    else if (active > 0) rows[active - 1]?.focus()
    else input.current?.focus()
  }
  return <Modal title={preview ? '题目预览' : '搜索题库'} width={688} onClose={onClose}>
    <div hidden={!!preview} className="find" onKeyDown={navigate}>
      <div className="find-field">
        <Magnifier size={21} aria-hidden="true"/>
        <input ref={input} type="search" maxLength={100} autoComplete="off" placeholder="搜索科目、题库、章节或题目"
          aria-label="搜索关键词" value={value} enterKeyHint="search"
          onChange={event => change(event.target.value)}
          onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}/>
        {value && <button className="icon-btn" aria-label="清空搜索" onClick={() => { change(''); input.current?.focus() }}>
          <CircleX size={17}/>
        </button>}
      </div>
      <div role="group" aria-label="搜索范围，可多选" className="find-kinds">
        <button aria-pressed={!kinds.length} onClick={() => toggle()}>全部</button>
        {(Object.keys(categories) as Kind[]).map(kind => <button key={kind} aria-pressed={kinds.includes(kind)}
          onClick={() => toggle(kind)}>{categories[kind]}</button>)}
        <span className="find-total" aria-live="polite">{data && '共 ' + data.total + ' 项'}</span>
      </div>
      <div ref={results} className="find-results">
        {!keyword ? !kinds.length ? <Suggestions filters={filters} onSubject={onSubject}/> :
          <p className="find-message">输入关键词查找{kinds.map(k => categories[k]).join('、')}</p>
          : !data ? <Status {...matches}/> : hits.length ? hits.map(item =>
            <button key={item.kind + item.id} className="find-hit" onClick={e => choose(item, e.currentTarget)}>
              <ResultLabel item={item} keyword={keyword}/>
            </button>) :
            <div className="find-message" role="status">
              没有找到相关内容，试试更短的关键词。
              {!!kinds.length && <button className="btn" onClick={() => toggle()}>搜索全部类型</button>}
            </div>}
      </div>
      {pages > 1 && <nav className="find-pages" aria-label="搜索结果分页">
        <button className="icon-btn" disabled={page === 1} aria-label="上一页" onClick={() => setPage(page - 1)}><ChevronLeft size={17}/></button>
        <span>{page} / {pages}</span>
        <button className="icon-btn" disabled={page >= pages} aria-label="下一页" onClick={() => setPage(page + 1)}><ChevronRight size={17}/></button>
      </nav>}
    </div>
    {preview && <>
      <button className="find-back" onClick={() => setPreview('')} autoFocus><ArrowLeft size={16}/>返回搜索结果</button>
      <Preview id={preview} onPractice={onPractice}/>
    </>}
  </Modal>
}
