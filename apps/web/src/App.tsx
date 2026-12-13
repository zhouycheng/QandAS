import { useEffect, useRef, useState } from 'react'
import { Bell, BookOpen, ChevronDown, ChevronLeft, CircleUserRound, History, LoaderCircle, NotebookTabs, Search as Magnifier, Settings, Star, X } from 'lucide-react'
import logo from '../../miniapp/miniprogram/assets/brand/app-icon.jpg'
import { api, getAuth, observeAuth } from './api'
import { Catalog, type CatalogSelection } from './Catalog'
import { Configure, type Setup } from './Configure'
import { create, getResult, resume, type Session } from './practice'
import { usePreferences } from './account/preferences'
import type { Page, Scope } from './types'
import { Modal } from './Modal'
import { Content } from './Content'
import Account from './account/Account'
import Review from './review/Review'
import Search from './discover/Search'
import { Quiz } from './Quiz'
import { Status, useResource } from './useResource'

const navigation = {
  catalog: {title:'题库练习',Icon:BookOpen}, records: {title:'学习记录',Icon:History},
  wrong: {title:'错题本',Icon:NotebookTabs}, favorites: {title:'我的收藏',Icon:Star},
}
type Section = keyof typeof navigation
type Dialog = 'login' | 'settings' | 'profile' | 'search' | 'news'
const localKey = 'qanda.web.subject'
function readSelection(): CatalogSelection {
  try { return JSON.parse(localStorage.getItem(localKey) || 'null') || {id:'',filters:{}} }
  catch { return {id:'',filters:{}} }
}
function route() {
  const [name, id] = location.hash.slice(1).split('/')
  const section = Object.hasOwn(navigation,name) ? name as Section : 'catalog'
  return {section, id: id && /^[a-f0-9-]{36}$/i.test(id) ? id : ''}
}

type Announcement = {id:string; title:string; summary:string; body:string; publishAt?:string; updatedAt:string}
function News({close}:{close:()=>void}) {
  const [page,setPage] = useState(1)
  const [active,setActive] = useState<Announcement>()
  const news = useResource(String(page), signal => api<Page<Announcement>>('/announcements?pageSize=10&page='+page,{signal}))
  return <Modal title="学习公告" width={600} onClose={close}>
    {active ? <article className="news-body">
      <button className="btn" onClick={() => setActive(undefined)}><ChevronLeft size={16}/>全部公告</button>
      <h2>{active.title}</h2><Content text={active.body || active.summary}/>
    </article> : !news.value ? <Status {...news}/> : news.value.items.length ? <>
      {news.value.items.map(a => <button key={a.id} className="subject-row" onClick={() => setActive(a)}>
        <strong>{a.title}</strong><small>{(a.publishAt || a.updatedAt).slice(0,10)}</small></button>)}
      {news.value.total>10 && <div className="status">
        <button disabled={page===1} onClick={() => setPage(page-1)}>上一页</button>
        <button disabled={page*10>=news.value.total} onClick={() => setPage(page+1)}>下一页</button>
      </div>}
    </> : <p className="status">暂无学习公告</p>}
  </Modal>
}

export function App() {
  const [user, setUser] = useState(getAuth()?.userId || '')
  const [section,setSection] = useState(route().section)
  const [selection, setSelection] = useState(readSelection)
  const [dialog,setDialog] = useState<Dialog>()
  const [setup,setSetup] = useState<Setup>()
  const [session,setSession] = useState<Session>()
  const current = useRef<Session>()
  const ticket = useRef(0)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const me = useResource(user,signal => api<{nickname:string;avatarUrl?:string}>('/me',{signal}))
  const prefs = usePreferences()
  function choose(selection: CatalogSelection) {
    setSelection(selection)
    try { localStorage.setItem(localKey,JSON.stringify(selection)) } catch { /* The selection stays in memory. */ }
  }
  function close() {
    setDialog(undefined); setSetup(undefined); setError('')
  }
  function navigate(section: Section) {
    if (busy || session) return
    if (location.hash !== '#'+section) history.pushState(null,'','#'+section)
    setSection(section)
    close()
    window.scrollTo?.(0,0)
  }
  function configure(scope: Scope, mode?: Setup['mode'], banks?: Setup['banks']) {
    setDialog(undefined); setError(''); setSetup({scope,mode,banks})
  }
  async function launch(loader:()=>Promise<Session>, section: Section, push=true) {
    const key = ++ticket.current
    setBusy(true); setError('')
    try {
      const next = await loader()
      if (ticket.current !== key) { next.dispose(); return }
      if (push) history.pushState({practice:true},'', '#'+section+'/'+next.getState().id)
      current.current = next
      setSession(next)
      close()
    } catch (e) {
      if (ticket.current === key) {
        if (!push) history.replaceState(null,'','#'+section)
        setError((e as Error).message)
      }
    } finally { if (ticket.current === key) setBusy(false) }
  }
  function exit(next: Section = section) {
    current.current?.dispose()
    current.current = undefined
    setSession(undefined)
    setSection(next)
    close()
    history.replaceState(null,'','#'+next)
  }
  useEffect(() => {
    async function visit() {
      const dest = route()
      const key = ++ticket.current
      const old = current.current
      if (old) {
        try { await old.leave() }
        catch {
          if (key === ticket.current) history.replaceState(null,'','#'+dest.section+'/'+old.getState().id)
          return
        }
        if (key !== ticket.current) return
        current.current = undefined
        setSession(undefined)
      }
      setBusy(false); setSection(dest.section); close()
      if (dest.id) void launch(() => resume(dest.id),dest.section,false)
    }
    const pop = () => { void visit() }
    if (route().id) pop()
    window.addEventListener('popstate',pop)
    const unsubscribe = observeAuth(() => {
      ++ticket.current
      setUser(getAuth()?.userId || '')
      setBusy(false)
      if (current.current) exit('catalog')
      close()
    })
    return () => { ++ticket.current; window.removeEventListener('popstate',pop); unsubscribe(); current.current?.dispose() }
  }, [])
  useEffect(() => {
    if (!user) return
    const heartbeat = () => {
      if (!document.hidden && navigator.onLine) void api('/me/activity/heartbeat',{method:'POST',body:{}}).catch(() => {})
    }
    heartbeat()
    const timer = window.setInterval(heartbeat,60000)
    document.addEventListener('visibilitychange',heartbeat)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange',heartbeat) }
  },[user])
  useEffect(() => {
    document.title = (session ? session.getState().title : navigation[section].title) + ' · 题小搭'
    const shortcut = (e:KeyboardEvent) => {
      if (!session && !dialog && !busy && !setup && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault(); setDialog('search')
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  },[section,session,dialog,busy,setup])
  const login = () => setDialog('login')
  const account = (dialog === 'settings' || dialog === 'profile' || dialog === 'login') &&
    <Account mode={dialog} onClose={close} onChange={() => setUser(getAuth()?.userId || '')}/>
  if (session) return <>
    <Quiz session={session} prefs={prefs} settings={() => setDialog('settings')} onExit={() => exit()} onRecords={() => exit('records')}
      practice={({mode, order, feedback, count, duration, title, ...scope}) => {
        exit()
        configure({...scope, title:title || '再练一次', collectionChip:scope.collectionChip as Scope['collectionChip']},
          {mode,order,feedback,count,duration})
      }}/>
    {account}
  </>
  return <>
    <header className="site-head"><div className="container site-row">
      <button className="brand" onClick={() => navigate('catalog')}><img src={logo} alt=""/>题小搭</button>
      <nav>{(Object.keys(navigation) as Section[]).map(s => {
        const {Icon,title} = navigation[s]
        return <button key={s} onClick={() => navigate(s)} aria-current={s === section ? 'page' : undefined}><Icon size={19}/>{title}</button>
      })}</nav>
      <div className="utilities">
        <button className="search-field" aria-label="搜索题库和题目" onClick={() => setDialog('search')}>
          <Magnifier size={17}/><span>搜索科目、题库或题目</span><kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'} K</kbd>
        </button>
        {user && <button className="icon-btn" title="学习公告" aria-label="学习公告" onClick={() => setDialog('news')}><Bell size={20}/></button>}
        <button className="icon-btn" title="设置" aria-label="设置" onClick={() => setDialog('settings')}><Settings size={20}/></button>
        {user ? <button className="profile" onClick={() => setDialog('profile')}>
          {me.value?.avatarUrl ? <img src={me.value.avatarUrl} alt=""/> : <CircleUserRound/>}
          <span>{me.value?.nickname || '我的账号'}</span><ChevronDown size={15}/>
        </button> : <button className="btn primary login" onClick={login}>登录</button>}
      </div>
    </div></header>
    <main className="container main" key={user}>
      {section === 'catalog' ? <Catalog loggedIn={!!user} selection={selection} onSelect={choose} configure={configure} onSettings={() => setDialog('settings')} onResume={id => launch(() => resume(id),section)} /> :
      <Review section={section} loggedIn={!!user} onLogin={login} onBrowse={() => navigate('catalog')}
         onResume={id => launch(() => resume(id),section)} onResult={id => launch(() => getResult(id),section)} onPractice={configure}/>}
    </main>
    {account}
    {dialog === 'news' && <News close={close}/>}
    {dialog === 'search' && <Search filters={selection.filters} onClose={close} onSubject={id => { choose({...selection,id}); navigate('catalog') }} onPractice={configure}/>}
    {setup && <Configure setup={setup} loggedIn={!!user} busy={busy} error={error} onClose={() => { if (!busy) close() }}
      onLogin={() => { close(); login() }} onStart={o => launch(() => create(o),section)}/>}
    {!setup && busy && <div className="busy" role="status"><span><LoaderCircle className="spin"/>正在恢复练习…</span></div>}
    {!setup && error && <div className="toast" role="alert">{error}<button onClick={() => setError('')} aria-label="关闭"><X size={17} /></button></div>}
  </>
}
