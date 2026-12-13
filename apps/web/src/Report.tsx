import { useState } from 'react'
import { ArrowLeft, RefreshCw, Clock3, NotepadText } from 'lucide-react'
import type { SessionState, PracticeOptions } from './practice'
import { AnswerCard, clock, isWrong } from './AnswerCard'

export function Report({state,go,exit,practice,records}:{
  state:SessionState; go:(i:number)=>void; exit:()=>void; records:()=>void; practice:(o:PracticeOptions)=>void
}) {
  const {objective, shortAnswer, totalCount, answeredCount} = state.summary!
  const [filter,setFilter] = useState(false)
  const wrong = state.items.filter(isWrong)
  const objectiveMisses = wrong.filter(item => item.question.type !== 'SHORT_ANSWER')
  const shortMisses = wrong.filter(item => item.question.type === 'SHORT_ANSWER')
  function retryButton(items: typeof wrong, subjective: boolean) {
    if (!items.length || state.guest) return null
    const title = items.length === wrong.length ? '错题重练' : subjective ? '简答错题重练' : '客观错题重练'
    const banks = [...new Set(items.map(item => item.question.questionBankId))]
    return <button className="btn" onClick={() => practice({
      title, questionBankId:banks[0], questionBankIds:banks, selectionKind:'WRONG',
      collectionChip:subjective ? 'subjective' : 'all', questionIds:items.map(item => item.question.id),
      count:items.length, mode:'practice',feedback:'IMMEDIATE',duration:0,order:'order',
    })}>{title}</button>
  }
  return <main className="report">
    <header><button onClick={exit}><ArrowLeft size={18}/>返回</button><button onClick={records}>学习记录</button></header>
    <section className="panel">
      <div className="report-head">
        <div><h1>练习报告</h1><p>{state.title}</p><span><Clock3 size={16}/>{clock(state.durationSeconds)}</span><span><NotepadText size={16}/>已答 {answeredCount} / {totalCount} 题</span></div>
        {objective.score != null && <div className="score"><strong>{objective.score}</strong>客观题得分</div>}
      </div>
      <div className="report-body">
        {objective.count > 0 && shortAnswer.count > 0 && <p className="metric-heading">客观题 {objective.count} 道，已答 {objective.answered} 道</p>}
        {objective.count > 0 && <div className="metrics">
          <span><b className="correct">{objective.correct}</b>答对</span><span><b className="wrong">{objective.wrong}</b>答错</span>
          <span><b>{objective.unanswered}</b>未答</span>
          <span title="客观题答对数除以客观题已答数"><b>{objective.accuracy == null ? '—' : Math.round(objective.accuracy*100)+'%'}</b>正确率</span>
        </div>}
        {shortAnswer.count > 0 && <div className="short-summary">
          简答题 {shortAnswer.count} 道，已答 {shortAnswer.answered} 道
          {shortAnswer.answered > shortAnswer.rated && <button onClick={() => go(state.items.findIndex(i => i.outcome === 'SELF_RATED' && !i.selfAssessment))}>去自评</button>}
          {shortAnswer.rated > 0 && <span>已掌握 {shortAnswer.correct} 道，还需复习 {shortAnswer.wrong} 道</span>}
        </div>}
        <AnswerCard state={state} go={go} summary/>
        {state.guest && <p className="guest-note">试答记录仅保存在当前浏览器。</p>}
        <div className="report-actions">
          <button className="btn" onClick={() => practice(state.options)}><RefreshCw size={16}/>再练一次</button>
          {retryButton(objectiveMisses,false)}
          {retryButton(shortMisses,true)}
          {!!wrong.length && <button className="btn" onClick={() => setFilter(!filter)} aria-pressed={filter}>{filter ? '收起错题' : '查看错题'}</button>}
          <button className="btn primary" onClick={() => go(0)}>查看解析</button>
        </div>
        {filter && <div className="report-misses">{wrong.map(i => <button key={i.itemId} onClick={() => go(state.items.indexOf(i))}>
          <b>第 {state.items.indexOf(i)+1} 题</b><span>{i.question.stem}</span>
        </button>)}</div>}
      </div>
    </section>
  </main>
}
