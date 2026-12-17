import { useRef, useState } from 'react'
import { BookOpen, CalendarDays, CheckCheck, ChevronRight, Clock3, FilePenLine, FileText, RotateCw } from 'lucide-react'
import { SelectMenu } from '../SelectMenu'
import { trialRecords } from '../practice/trial'
import type { Page } from '../types'
import type { ReviewProps } from './Review'
import { dateLabel, duration, recordAction, type RecordRow } from './model'
import { Notebook, Pagination, Pending, useRead } from './shared'

type RecordProps = Pick<ReviewProps, 'onResult' | 'onResume' | 'onBrowse'>
const modes = { order: '顺序练习', practice: '随机练习', test: '模拟考试', view: '背题' }

function RecordList({ rows, onResult, onResume, onBrowse }: RecordProps & { rows: RecordRow[] }) {
  if (!rows.length) return <div className="rv-empty">
    <Notebook/>
    <h2>还没有练习记录</h2>
    <p>开始一次练习后，可以在这里接着答题或回看解析。</p>
    {onBrowse && <button className="btn primary" onClick={onBrowse}><BookOpen size={17}/>去选题库</button>}
  </div>
  return <ul className="rv-history">
    {rows.map(row => {
      const action = recordAction(row)
      const active = action === 'resume'
      const done = action === 'result'
      const Icon = active ? FilePenLine : done ? CheckCheck : FileText
      return <li key={row.id} className={'rv-record rv-' + action}>
        <div className="rv-mode-icon"><Icon size={21}/></div>
        <div className="rv-main">
          <div className="rv-record-title">
            <strong>{row.title || '题库练习'}</strong>
            <span>{active ? '进行中' : done ? '已完成' : action === 'syncing' ? '交卷中' : '已取消'}</span>
          </div>
          <div className="rv-meta">
            <time dateTime={row.createdAt}>{dateLabel(row.createdAt, true)}</time>
            <span>{row.mode ? modes[row.mode] : '练习'} · {row.questionCount} 题</span>
            <span><Clock3 size={13}/>{duration(row.durationSeconds)}</span>
          </div>
        </div>
        {(active || done) && <button className={active ? 'btn rv-resume-btn' : 'rv-link'} onClick={() => (active ? onResume : onResult)(row.id)}>
          {active ? '继续答题' : '查看报告'}<ChevronRight size={15}/>
        </button>}
      </li>
    })}
  </ul>
}

function OnlineHistory(props: RecordProps) {
  const [page, setPage] = useState(1)
  const ref = useRef<HTMLElement>(null)
  const records = useRead<Page<RecordRow>>('/me/recent-learning?page=' + page + '&pageSize=8')
  return <section className="rv-list panel" ref={ref}>
    <header className="rv-line">
      <h2>练习记录{records.data && <small>{records.data.total}</small>}</h2>
      <button className="icon-btn" title="刷新记录" aria-label="刷新记录" onClick={records.retry}><RotateCw size={16}/></button>
    </header>
    {!records.data ? <Pending {...records}/> : <>
      <RecordList rows={records.data.items} {...props}/>
      <Pagination {...records.data} change={n => { setPage(n); ref.current?.scrollIntoView({ block: 'start' }) }}/>
    </>}
  </section>
}

interface Statistics {
  practiceCount: number
  answerAttemptCount: number
  objectiveAccuracy: number | null
  durationSeconds: number
}
interface Day {
  date: string
  answeredCount: number
}

function WeekChart() {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
  const offset = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10)
  const days = useRead<Day[]>('/me/statistics/days?startDate=' + offset(-6) + '&endDateExclusive=' + offset(1))
  if (!days.data) return <Pending {...days}/>
  const maximum = Math.max(...days.data.map(day => day.answeredCount), 1)
  return <section className="rv-chart">
    <h3>近 7 天答题量</h3>
    <ol>{days.data.map(day => <li key={day.date}>
      <span>{day.answeredCount}</span>
      <i style={{ height: 82 * day.answeredCount / maximum + 'px' }}/>
      <time dateTime={day.date}>{day.date === today ? '今天' : day.date.slice(5).replace('-', '/')}</time>
    </li>)}</ol>
  </section>
}

function StatisticsPanel() {
  const [period, setPeriod] = useState('ALL')
  const stats = useRead<Statistics>('/me/statistics?period=' + period)
  const data = stats.data
  return <aside className="panel rv-statistics">
    <header className="rv-line">
      <h2>学习统计</h2>
      <SelectMenu label="统计时间" icon={CalendarDays} value={period} onChange={setPeriod} filtered={period !== 'ALL'}
        choices={[{value:'ALL',label:'全部时间'}, {value:'DAY',label:'今天'},
          {value:'WEEK',label:'近 7 天'}, {value:'MONTH',label:'近 30 天'}]}/>
    </header>
    {!data ? <Pending {...stats}/> : <dl className="rv-stat-grid">
      <div><dt>已交卷</dt><dd>{data.practiceCount}<small>次</small></dd></div>
      <div><dt>累计答题</dt><dd>{data.answerAttemptCount}<small>题次</small></dd></div>
      <div><dt>客观题正确率</dt><dd>{data.objectiveAccuracy == null ? '—' : Math.round(data.objectiveAccuracy * 100) + '%'}</dd></div>
      <div><dt>练习时长</dt><dd>{duration(data.durationSeconds)}</dd></div>
    </dl>}
    <WeekChart/>
  </aside>
}

function LocalHistory(props: RecordProps) {
  let rows: RecordRow[]
  try {
    rows = trialRecords().map(item => ({ ...item, questionCount: item.totalQuestions }))
  } catch {
    return <p className="rv-notice" role="alert">本机试答记录读取失败，请检查浏览器存储权限。</p>
  }
  return <RecordList rows={rows} {...props}/>
}

export function Records({ loggedIn, onResult, onResume, onLogin, onBrowse }: ReviewProps) {
  const actions = { onResume, onResult, onBrowse }
  if (!loggedIn) return <div className="panel">
    <header className="rv-line">
      <h2>本机试答</h2>
      <button className="rv-link" onClick={onLogin}>登录查看云端记录<ChevronRight size={16}/></button>
    </header>
    <LocalHistory {...actions}/>
  </div>
  return <div className="rv-columns">
    <OnlineHistory {...actions}/>
    <StatisticsPanel/>
  </div>
}
