import { useEffect, useRef } from 'react'
import { Flag } from 'lucide-react'
import { hasAnswer, type Item, type SessionState } from './practice'

export function isWrong(item: Item) {
  return item.outcome === 'WRONG' || item.selfAssessment === 'WRONG'
}
function answerStatus(item: Item, state: SessionState) {
  if (state.mode === 'view') return ''
  if (item.revealed && isWrong(item)) return 'incorrect'
  if (item.revealed && (item.outcome === 'CORRECT' || item.selfAssessment === 'CORRECT')) return 'correct'
  return hasAnswer(item.answer) ? 'answered' : 'unanswered'
}
const labels = { incorrect:'答错', correct:'答对', answered:'已答', unanswered:'未答' }
export function AnswerCard({ state, go, summary }: { state:SessionState; go:(index:number)=>void; summary?:boolean }) {
  const {items, currentIndex, answeredCount, mode, feedback} = state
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
      <h2>答题卡</h2>
      <span>{view ? '当前' : '已答'} <b>{view ? currentIndex+1 : answeredCount}</b> / {items.length}</span>
    </div>
    {!summary && <progress max={items.length} value={view ? currentIndex+1 : answeredCount}/>}
    <div className="number-grid" ref={grid}>
      {items.map((item,i) => {
        const status = answerStatus(item,state)
        return <button type="button" className={status} key={item.itemId} onClick={() => go(i)}
          aria-current={!summary && currentIndex === i ? 'step' : undefined}
          aria-label={'第 '+(i+1)+' 题'+(status ? '，'+labels[status] : '')+(item.marked ? '，已标记' : '')}>
          {i+1}{item.marked && <Flag size={12} fill="currentColor"/>}
        </button>
      })}
    </div>
    {!view && <div className="card-legend">
      {Object.entries(labels).map(([cls,name]) => {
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
