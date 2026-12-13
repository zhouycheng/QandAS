import { createElement, lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Copy, Check, ZoomIn } from 'lucide-react'
import { parseContent, parseBlankContent, type ContentNode } from '@qanda/content-format'
import { Modal } from './Modal'
import { practiceAsset } from './practice'
import './content.css'

const Formula = lazy(() => import('./MathFormula'))
function Attachment({ id, alt = '题目插图' }: { id: string; alt?: string }) {
  const [src, setSrc] = useState('')
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    let url = ''
    setSrc('')
    practiceAsset(id).then(blob => {
      if (current) { url = URL.createObjectURL(blob); setSrc(url) }
    }).catch(() => { if (current) setSrc('error') })
    return () => { current = false; if (url) URL.revokeObjectURL(url) }
  }, [id, attempt])
  if (!src) return <span role="status">图片载入中…</span>
  if (src === 'error') return <button type="button" onClick={() => setAttempt(n => n + 1)}>重新加载图片</button>
  return <>
    <span className="q-image" role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') setOpen(true) }} onClick={e => { e.stopPropagation(); setOpen(true) }}>
      <img src={src} alt={alt} /><ZoomIn size={18} />
    </span>
    {open && <Modal title={alt} onClose={() => setOpen(false)} width={900}><img className="large-image" src={src} alt={alt} /></Modal>}
  </>
}
function CodeBlock({ node, children }: { node: ContentNode; children: ReactNode }) {
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!status) return
    const id = window.setTimeout(() => setStatus(''), 1800)
    return () => clearTimeout(id)
  }, [status])
  return <div className="q-code">
    <div><span>{node.language}</span><button type="button" onClick={e => {
      e.stopPropagation()
      navigator.clipboard.writeText(node.raw || '').then(() => setStatus('已复制'), () => setStatus('请手动复制'))
    }}>{status === '已复制' ? <Check /> : <Copy />}{status || '复制'}</button></div>
    <pre tabIndex={0}><code>{children}</code></pre>
  </div>
}
export function Content({ text, format, assetIds, blank, attachments = true }: {
  text?: string | null; format?: string | null; assetIds?: string[] | null
  blank?: (index: number) => ReactNode; attachments?: boolean
}) {
  const nodes = useMemo(() => {
    const value = text || ''
    return (/\{\{\d+\}\}/.test(value) ? parseBlankContent : parseContent)(value, format || 'MARKDOWN', true)
  }, [text, format])
  const used = new Set<string>()
  const render = (nodes: ContentNode[]): ReactNode => nodes.map((node, i) => {
    if (node.text !== undefined) return node.text
    if (node.assetId && assetIds?.includes(node.assetId)) {
      used.add(node.assetId)
      return <Attachment key={node.assetId} id={node.assetId} alt={node.children?.[0]?.text || undefined} />
    }
    if (node.tex) return <Suspense key={i} fallback={node.tex}><Formula display={node.display} tex={node.tex} /></Suspense>
    if (node.blankIndex !== undefined) return <span key={i} className="q-blank">{blank ? blank(node.blankIndex) : '　　　　'}</span>
    const children = render(node.children || [])
    if (node.tag === 'pre') return <CodeBlock node={node} key={i}>{children}</CodeBlock>
    if (node.tag === 'table') return <div className="q-table" key={i}><table>{children}</table></div>
    return createElement(node.tag || 'span', {
      key: i, className: node.token ? 'tok-' + node.token : undefined,
      ...(node.tag === 'a' && { href: node.href, target: '_blank', rel: 'noreferrer' }),
      ...(node.tag === 'ol' && { start: node.start }),
    }, node.tag === 'br' || node.tag === 'hr' ? undefined : children)
  })
  return <div className="q-content">{render(nodes)}
    {attachments && assetIds?.filter(id => !used.has(id)).map(id => <Attachment id={id} key={id} />)}
  </div>
}
