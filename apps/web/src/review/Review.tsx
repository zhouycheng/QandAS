import { getAuth } from '../api'
import type { Scope } from '../types'
import { Records } from './Records'
import { Collection } from './Collection'
import { Notebook } from './shared'
import './review.css'

export interface ReviewProps {
  section: 'records' | 'wrong' | 'favorites'
  loggedIn: boolean
  onLogin: () => void
  onResume: (id: string) => void
  onResult: (id: string) => void
  onPractice: (scope: Scope) => void
  onBrowse?: () => void
}

export default function Review(props: ReviewProps) {
  const { section, loggedIn, onLogin, onPractice } = props
  const title = { records: '学习记录', wrong: '错题本', favorites: '我的收藏' }[section]
  const saved = section === 'favorites'
  return <section className="rv-page" aria-label={title} key={section + (getAuth()?.userId ?? '')}>
    <h1>{title}</h1>
    {section === 'records' ? <Records {...props} />
      : loggedIn ? <Collection kind={saved ? 'FAVORITE' : 'WRONG'} onPractice={onPractice} />
        : <div className="panel rv-empty">
          <Notebook saved={saved} />
          <h2>登录后查看{saved ? '收藏' : '错题'}</h2>
          <p>{saved ? '练习时点亮星标，就能把想再看的题目收到这里。' : '答错的客观题和自评待复习的简答题都可以在这里重练。'}</p>
          <button className="btn primary" onClick={onLogin}>登录账号</button>
        </div>}
  </section>
}
