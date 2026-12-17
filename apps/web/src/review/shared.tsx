import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, LoaderCircle, RefreshCw } from 'lucide-react'
import { api } from '../api'

export function useRead<T>(url: string, revision = 0) {
  const [attempt, setAttempt] = useState(0)
  const [response, setResponse] = useState<{ key: string; data?: T; error?: string }>()
  const key = JSON.stringify([url, revision, attempt])
  useEffect(() => {
    const ctrl = new AbortController()
    api<T>(url, { signal: ctrl.signal }).then(
      data => { if (!ctrl.signal.aborted) setResponse({ key, data }) },
      err => {
        if (!ctrl.signal.aborted) setResponse({ key, error: err.message || '加载失败，请重试' })
      },
    )
    return () => ctrl.abort()
  }, [key, url])
  const current = response?.key === key ? response : undefined
  return { data: current?.data, error: current?.error, retry: () => setAttempt(v => v + 1) }
}

export function Pending({ error, retry }: { error?: string; retry: () => void }) {
  return error ? <div role="alert" className="rv-notice">
    {error}<button className="btn" onClick={retry}><RefreshCw size={15} />重试</button>
  </div> : <div role="status" className="rv-notice"><LoaderCircle className="rv-loading" size={19} />加载中</div>
}

export function Pagination({ page, pageSize, total, change }: { page: number; pageSize: number; total: number; change: (next: number) => void }) {
  const pages = Math.ceil(total / pageSize)
  if (pages < 2) return null
  return <nav aria-label="翻页" className="rv-pages">
    <span>共 {total} 条</span>
    <button className="icon-btn" aria-label="上一页" disabled={page === 1} onClick={() => change(page - 1)}><ChevronLeft size={17}/></button>
    <span>{page} / {pages}</span>
    <button className="icon-btn" aria-label="下一页" disabled={page >= pages} onClick={() => change(page + 1)}><ChevronRight size={17}/></button>
  </nav>
}

export function Notebook({ saved = false }: { saved?: boolean }) {
  return <svg className="rv-notebook" width="155" height="122" viewBox="0 0 155 122" fill="none" aria-hidden="true">
    <ellipse cx="78" cy="107" rx="56" ry="6" fill="#e9effa"/>
    <path d="M22 60h12m-6-6v12m91-39h9m-4.5-4.5v9" stroke="#edba60" strokeWidth="2.3" strokeLinecap="round"/>
    <circle cx="31" cy="29" r="3" fill="#adcbff"/>
    <circle cx="134" cy="77" r="2.5" fill="#adcbff"/>
    <g transform="rotate(-9 78 60)">
      <rect x="43" y="18" width="69" height="87" rx="8" fill="#2149a5"/>
      <rect x="46" y="16" width="64" height="86" rx="7" fill="#d5e3fa"/>
      <rect x="44" y="13" width="66" height="86" rx="7" fill="#4278e1"/>
      <rect x="50" y="13" width="57" height="83" rx="5" fill="#fdfefe" stroke="#b7cef5"/>
      <path d="M42 29h13m-13 15h13M42 59h13M42 74h13M42 89h13" stroke="#234c98" strokeWidth="3.5" strokeLinecap="round"/>
      <path d="M64 31h16" stroke="#537dc8" strokeWidth="4" strokeLinecap="round"/>
      <path d="M64 44h30M64 55h25M64 66h30M64 77h18" stroke="#c2d5ef" strokeWidth="3" strokeLinecap="round"/>
      <path d="M87 12h13v25l-6.5-5-6.5 5Z" fill={saved ? '#f1aa35' : '#6da1f7'}/>
    </g>
    <g transform="rotate(33 108 75)">
      <path d="M103 48h10v47l-5 11-5-11Z" fill="#f7d49c"/>
      <path d="M103 48h10v47h-10Z" fill="#f6b53c"/>
      <path d="M109 48h4v47h-4Z" fill="#ec913a"/>
      <path d="M103 49a5 5 0 0 1 10 0v6h-10Z" fill="#224b9f"/>
      <path d="M106 101h4l-2 5Z" fill="#254472"/>
    </g>
  </svg>
}
