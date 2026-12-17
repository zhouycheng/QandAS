import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookOpenCheck, Check, ChevronDown, ChevronRight, Clock3, History, ListX, Minus, NotepadText, RefreshCw, X } from 'lucide-react'
import { parseContent, plainText } from '@qanda/content-format'
import type { SessionState, PracticeOptions, Summary } from './practice'
import { AnswerCard, clock, isWrong, useDocumentProgress } from './AnswerCard'
import './report.css'

function Score({ score }: { score: number }) {
  return <div className="report-score" role="img" aria-label={`客观题得分 ${score} 分，满分 100 分`}>
    <svg viewBox="0 0 140 140" aria-hidden="true" fill="none" strokeWidth="9">
      <circle cx="70" cy="70" r="63" stroke="#eaf0fb"/>
      {score > 0 && <circle cx="70" cy="70" r="63" stroke="currentColor" strokeLinecap="round"
        transform="rotate(-90 70 70)" pathLength="100" strokeDasharray={score+' 100'}/>}
    </svg>
    <strong>{score}<small>分</small></strong>
    <span>满分 100</span>
  </div>
}

function ObjectiveResult({ result }: { result: Summary['objective'] }) {
  return <section>
    <div className="report-section-title">
      <h2>客观题</h2><span>已答 {result.answered} / {result.count} 题</span>
    </div>
    <div className="report-metrics">
      {result.score != null && <Score score={result.score}/>}
      <dl>
        <div><dt><Check className="report-right"/>答对</dt><dd>{result.correct}</dd></div>
        <div><dt><X className="report-wrong"/>答错</dt><dd>{result.wrong}</dd></div>
        <div><dt><Minus/>未答</dt><dd>{result.unanswered}</dd></div>
        <div title="答对题数除以已答客观题数"><dt>已答正确率</dt>
          <dd>{result.accuracy == null ? '—' : Math.round(result.accuracy*100)+'%'}</dd>
        </div>
      </dl>
    </div>
  </section>
}

export function Report({state,go,exit,practice,records}:{
  state:SessionState; go:(i:number)=>void; exit:()=>void; records:()=>void; practice:(o:PracticeOptions)=>void
}) {
  const {objective, shortAnswer, totalCount, answeredCount} = state.summary!
  const docs = useDocumentProgress(state.items)
  const [showMisses,setShowMisses] = useState(false)
  const misses = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (showMisses) misses.current?.firstElementChild?.scrollIntoView?.({block:'nearest'})
  }, [showMisses])
  const wrong = state.items.flatMap((item,index) => isWrong(item) ? [{item,index}] : [])
  const objectiveMisses = wrong.filter(({item}) => item.question.type !== 'SHORT_ANSWER')
  const shortMisses = wrong.filter(({item}) => item.question.type === 'SHORT_ANSWER')
  const pending = shortAnswer.answered - shortAnswer.rated
  function retryButton(items: typeof wrong, subjective: boolean) {
    if (!items.length || state.guest) return null
    const title = items.length === wrong.length ? '错题重练' : subjective ? '简答错题重练' : '客观错题重练'
    const banks = [...new Set(items.map(({item}) => item.question.questionBankId))]
    return <button className="btn" onClick={() => practice({
      title, questionBankId:banks[0], questionBankIds:banks, selectionKind:'WRONG',
      collectionChip:subjective ? 'subjective' : 'all', questionIds:items.map(({item}) => item.question.id),
      count:items.length, mode:'practice',feedback:'IMMEDIATE',duration:0,order:'order',
    })}>{title}</button>
  }
  return <main className="report">
    <header className="report-nav">
      <button onClick={exit}><ArrowLeft size={18}/>返回</button>
      <h1>{docs.only ? '阅读报告' : '练习报告'}</h1>
      <button onClick={records}><History size={17}/>学习记录</button>
    </header>
    <article className="panel report-sheet">
      <div className="report-cover">
        <h2>{state.title}</h2>
        <div className="report-meta">
          <span><Clock3/>用时 {clock(state.durationSeconds)}</span>
          <span><NotepadText/>{docs.count ? '已完成' : '已答'} {answeredCount} / {totalCount} {docs.count ? '项' : '题'}</span>
        </div>
      </div>
      <div className="report-body">
        <div className="report-results">
          {docs.count > 0 && <section>
            <div className="report-section-title">
              <h2>Markdown 文档</h2><span>已读 {docs.read} / {docs.count} 篇</span>
            </div>
            <div className="report-assessment">
              文档不计入成绩
              {docs.unread > 0 && <button onClick={() => go(state.items.findIndex(i => i.question.type === 'MARKDOWN' && i.outcome !== 'READ'))}>查看未读<ChevronRight size={15}/></button>}
            </div>
          </section>}
          {objective.count > 0 && <ObjectiveResult result={objective}/>}
          {shortAnswer.count > 0 && <section className="report-short">
            <div className="report-section-title">
              <h2>简答题</h2><span>已答 {shortAnswer.answered} / {shortAnswer.count} 题</span>
            </div>
            {(shortAnswer.answered > 0 || !objective.count) && <div className="report-assessment">
              {shortAnswer.rated > 0 && <>
                <span>已掌握 {shortAnswer.correct} 道</span>
                <span>还需复习 {shortAnswer.wrong} 道</span>
              </>}
              {!objective.count && <span>未答 {shortAnswer.count - shortAnswer.answered} 道</span>}
              {pending > 0 && <>
                <span>待自评 {pending} 道</span>
                <button onClick={() => go(state.items.findIndex(i => i.outcome === 'SELF_RATED' && !i.selfAssessment))}>去自评<ChevronRight size={15}/></button>
              </>}
            </div>}
          </section>}
        </div>
        <AnswerCard state={state} go={go} summary/>
      </div>
      <footer className="report-footer">
        {!!wrong.length && <button className="report-toggle" onClick={() => setShowMisses(!showMisses)}
          aria-expanded={showMisses} aria-controls={showMisses ? 'report-misses' : undefined}>
          <ListX size={18}/>{showMisses ? '收起错题' : '查看错题'}<span aria-hidden="true">{wrong.length}</span><ChevronDown size={15}/>
        </button>}
        <div className="report-actions">
          <button className="btn" onClick={() => practice(state.options)}><RefreshCw size={16}/>{docs.only ? '重新阅读' : '再练一次'}</button>
          {retryButton(objectiveMisses,false)}
          {retryButton(shortMisses,true)}
          <button className="btn primary" onClick={() => go(0)}><BookOpenCheck size={17}/>{docs.only ? '回看文档' : docs.count ? '回看全部' : '查看解析'}</button>
        </div>
      </footer>
      {showMisses && <div ref={misses} id="report-misses" className="report-misses">
        {wrong.map(({item:{itemId,question},index}) => <button key={itemId} onClick={() => go(index)}>
          <b>第 {index+1} 题</b>
          <span>{plainText(parseContent(question.stem,question.contentFormat)).replace(/\{\{\d+\}\}/g, '______').trim() || '查看完整题目'}</span>
          <ChevronRight size={16}/>
        </button>)}
      </div>}
    </article>
    {state.guest && <p className="guest-note">试答记录仅保存在当前浏览器。</p>}
  </main>
}
