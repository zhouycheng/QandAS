import { createElement, lazy, memo, Suspense, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { Copy, Check, ZoomIn } from 'lucide-react'
import { parseContent, parseBlankContent, plainText, type ContentNode } from '@qanda/content-format'
import { DocumentOutline, scrollDocumentTarget } from './DocumentOutline'
import { Modal } from './Modal'
import { practiceAsset, type Question } from './practice'
import './content.css'

const Formula = lazy(() => import('./MathFormula'))
function Attachment({ id, alt = '题目插图', linked }: { id: string; alt?: string; linked?: boolean }) {
  const [src, setSrc] = useState('')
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
  return <ZoomImage src={src} alt={alt} linked={linked}/>
}
function ZoomImage({ src, alt, title, linked }: { src: string; alt: string; title?: string; linked?: boolean }) {
  const [open, setOpen] = useState(false)
  if (linked) return <img src={src} alt={alt} title={title} referrerPolicy="no-referrer" loading="lazy"/>
  return <>
    <button type="button" className="q-image" title={title} aria-label={'放大查看' + (alt || '插图')} onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true) }}>
      <img src={src} alt={alt} referrerPolicy="no-referrer" loading="lazy"/><ZoomIn size={18} />
    </button>
    {open && <Modal title={alt || '插图'} onClose={() => setOpen(false)} width={900}><img className="large-image" src={src} alt={alt} referrerPolicy="no-referrer" /></Modal>}
  </>
}
function followAnchor(event: MouseEvent<HTMLAnchorElement>) {
  // The application uses the URL hash for navigation. Keep links scoped to this document.
  event.preventDefault()
  const article = event.currentTarget.closest('.q-document')
  if (!article) return
  let target = event.currentTarget.hash.slice(1)
  try { target = decodeURIComponent(target) } catch { /* An incomplete escape can be a literal percent. */ }
  const heading = Array.from(article.querySelectorAll<HTMLElement>('[data-anchor]')).find(el => el.dataset.anchor === target)
  if (heading) {
    heading.focus({ preventScroll: true })
    scrollDocumentTarget(heading)
  }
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
    return (format !== 'DOCUMENT' && /\{\{\d+\}\}/.test(value) ? parseBlankContent : parseContent)(value, format || 'MARKDOWN', true)
  }, [text, format])
  const used = new Set<string>()
  const render = (nodes: ContentNode[], linked = false): ReactNode => nodes.map((node, i) => {
    if (node.text !== undefined) return node.text
    // Inline image references are verified by the API and omitted from the trailing attachment list.
    if (node.assetId && (format === 'DOCUMENT' || assetIds?.includes(node.assetId))) {
      used.add(node.assetId)
      return <Attachment key={i + node.assetId} id={node.assetId} alt={node.children?.[0]?.text || undefined} linked={linked}/>
    }
    if (node.tag === 'img') return node.src && /^https:\/\//i.test(node.src)
      ? <ZoomImage key={i} src={node.src} alt={node.children?.[0]?.text || ''} title={node.title} linked={linked}/> : node.children?.[0]?.text
    if (node.tex) return <Suspense key={i} fallback={node.tex}><Formula display={node.display} tex={node.tex} /></Suspense>
    if (node.blankIndex !== undefined) return <span key={i} className="q-blank">{blank ? blank(node.blankIndex) : '　　　　'}</span>
    const children = render(node.children || [], linked || node.tag === 'a')
    if (node.tag === 'pre') return <CodeBlock node={node} key={i}>{children}</CodeBlock>
    if (node.tag === 'table') return <div className="q-table" key={i}><table>{children}</table></div>
    return createElement(node.tag || 'span', {
      key: i, className: node.token ? 'tok-' + node.token : undefined,
      title: node.title, style: node.align && { textAlign: node.align },
      ...(format === 'DOCUMENT' && /^h[1-6]$/.test(node.tag || '') && plainText(node.children || []).trim() && { 'data-section': true }),
      ...(node.anchor && { 'data-anchor': node.anchor, tabIndex: -1 }),
      ...(node.tag === 'a' && (node.href?.startsWith('#') ? { href: node.href, onClick: followAnchor }
        : { href: node.href, target: '_blank', rel: 'noreferrer' })),
      ...(node.tag === 'ol' && { start: node.start }),
    }, node.tag === 'br' || node.tag === 'hr' ? undefined : children)
  })
  return <>
    {format === 'DOCUMENT' && <DocumentOutline nodes={nodes}/>}
    <div className="q-content">{render(nodes)}
      {attachments && assetIds?.filter(id => !used.has(id)).map(id => <Attachment id={id} key={id} />)}
    </div>
  </>
}

// Keep large documents stable while the practice timer updates every second.
export const DocumentContent = memo(function DocumentContent({ question }: { question: Question }) {
  return <article className="q-document">
    <Content text={question.stem} format="DOCUMENT" assetIds={question.assetIds}/>
  </article>
})
