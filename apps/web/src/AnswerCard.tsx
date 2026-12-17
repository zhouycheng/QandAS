import { Fragment, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { BookOpen, FileText, Flag } from 'lucide-react'
import { hasAnswer, type Item, type SessionState } from './practice'

export function isWrong(item: Item) {
  return item.outcome === 'WRONG' || item.selfAssessment === 'WRONG'
}
function answerStatus(item: Item, state: SessionState) {
  if (state.mode === 'view') return ''
  if (item.question.type === 'MARKDOWN') return item.outcome === 'READ' ? 'read' : 'unread'
  if (item.revealed && isWrong(item)) return 'incorrect'
  if (item.revealed && (item.outcome === 'CORRECT' || item.selfAssessment === 'CORRECT')) return 'correct'
  return hasAnswer(item.answer) ? 'answered' : 'unanswered'
}
const labels = { incorrect:'答错', correct:'答对', answered:'已答', unanswered:'未答', read:'已读', unread:'未读' }

export function useDocumentProgress(items: Item[]) {
  return useMemo(() => {
    const docs = items.filter(item => item.question.type === 'MARKDOWN')
    const read = docs.filter(item => item.outcome === 'READ').length
    return { count: docs.length, read, unread: docs.length - read, only: docs.length === items.length }
  }, [items])
}

type ReadingGroup = { title: string; indices: number[] }

// 错题和收藏练习可能只选中部分小题，且同一材料的小题不一定连续。
export function useReadingGroups(items: Item[]) {
  return useMemo(() => {
    const byRevision = new Map<string,ReadingGroup>()
    const groups = items.map(({question}, index) => {
      const revision = question.material?.revisionId
      if (!revision) return undefined
      let group = byRevision.get(revision)
      if (!group) {
        group = {title:'阅读材料',indices:[]}
        byRevision.set(revision,group)
      }
      group.indices.push(index)
      return group
    })
    if (byRevision.size > 1) {
      let n = 0
      for (const group of byRevision.values()) group.title += ' ' + (++n)
    }
    return groups
  },[items])
}

function QuestionNumber({ state, index, group, local, summary, disabled, go }: {
  state:SessionState; index:number; group?:ReadingGroup; local?:boolean; summary?:boolean; disabled?:boolean; go:(i:number)=>void
}) {
  const item = state.items[index]
  const status = answerStatus(item,state)
  const number = group && group.indices.indexOf(index)+1
  const label = item.question.type === 'MARKDOWN' ? '第 '+(index+1)+' 题，Markdown 文档'
    : local ? '第 '+number+' 小题，全卷第 '+(index+1)+' 题'
    : '第 '+(index+1)+' 题'+(group ? '，'+group.title+'，第 '+number+' 小题' : '')
  return <button type="button" className={status} disabled={disabled} onClick={() => go(index)}
    aria-current={!summary && state.currentIndex === index ? 'step' : undefined}
    aria-label={label+(status ? '，'+labels[status] : '')+(item.marked ? '，已标记' : '')}>
    {local ? number : index+1}{item.marked && <Flag size={12} fill="currentColor"/>}
  </button>
}

export function ReadingNav({ group, state, go, disabled }: {
  group:ReadingGroup; state:SessionState; go:(i:number)=>void; disabled:boolean
}) {
  const strip = useRef<HTMLDivElement>(null)
  const current = group.indices.indexOf(state.currentIndex)+1
  useLayoutEffect(() => {
    const box = strip.current
    const active = box?.querySelector<HTMLElement>('[aria-current]')
    if (box && active && (active.offsetLeft < box.scrollLeft || active.offsetLeft + active.offsetWidth > box.scrollLeft + box.clientWidth)) {
      box.scrollLeft = active.offsetLeft + (active.offsetWidth - box.clientWidth) / 2
    }
  },[state.currentIndex])
  return <nav className="reading-nav" aria-label={group.title+'的小题导航'}>
    <span aria-live="polite">{group.indices.length > 1 ? '本篇第 '+current+' 小题' : '本次选中 1 小题'}</span>
    {group.indices.length > 1 && <div className="reading-numbers" ref={strip}>
      {group.indices.map(index => <QuestionNumber key={state.items[index].itemId} state={state} index={index}
        group={group} local disabled={disabled} go={go}/>)}
    </div>}
  </nav>
}

export function AnswerCard({ state, go, summary }: { state:SessionState; go:(index:number)=>void; summary?:boolean }) {
  const {items, currentIndex, answeredCount, mode, feedback} = state
  const groups = useReadingGroups(items)
  const docs = useDocumentProgress(items)
  const grouped = groups.some(Boolean) || (docs.count > 0 && !docs.only)
  const grid = useRef<HTMLDivElement>(null)
  const view = mode === 'view'
  const reveal = state.summary || feedback === 'IMMEDIATE'
  useEffect(() => {
    const box = grid.current
    const active = box?.querySelector<HTMLElement>('[aria-current]')
    if (box && active && (active.offsetTop < box.scrollTop || active.offsetTop + active.offsetHeight > box.scrollTop + box.clientHeight)) {
      box.scrollTop = active.offsetTop - box.clientHeight / 2
    }
  }, [currentIndex])
  return <div className="answer-card">
    <div className="card-title">
      <h2>{docs.only ? '阅读进度' : '答题卡'}</h2>
      {!summary && <span>{view ? '当前' : docs.only ? '已读' : docs.count ? '已完成' : '已答'} <b>{view ? currentIndex+1 : answeredCount}</b> / {items.length}</span>}
    </div>
    {!summary && <progress max={items.length} value={view ? currentIndex+1 : answeredCount}/>}
    <div className="number-grid" ref={grid}>
      {items.map((item,i) => {
        const group = groups[i]
        const doc = item.question.type === 'MARKDOWN'
        const newGroup = i === 0 || group !== groups[i-1] || doc !== (items[i-1].question.type === 'MARKDOWN')
        return <Fragment key={item.itemId}>
          {grouped && newGroup && <div className="number-heading">
            {group ? <><BookOpen size={15}/>{group.title}</> : <>{(summary || doc) && <FileText size={15}/>}{doc ? '文档' : '独立题'}</>}
          </div>}
          <QuestionNumber state={state} index={i} group={group} summary={summary} go={go}/>
        </Fragment>
      })}
    </div>
    {!view && <div className="card-legend">
      {Object.entries(labels).map(([cls,name]) => {
        if (cls === 'read' || cls === 'unread' ? !docs.count : docs.only) return null
        if (!reveal && ['correct','incorrect'].includes(cls)) return null
        if (cls === 'answered' && reveal && !items.some(i => answerStatus(i,state) === 'answered')) return null
        return <span key={cls}><i className={cls}/>{name}</span>
      })}
      {items.some(item => item.marked) && <span><Flag size={12} fill="currentColor"/>标记</span>}
    </div>}
  </div>
}

export function clock(seconds: number) {
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].slice(seconds>=3600 ? 0 : 1).map(n => String(n).padStart(2,'0')).join(':')
}
