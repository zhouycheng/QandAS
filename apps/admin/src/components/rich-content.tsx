import { createElement, lazy, Suspense, type MouseEvent, type ReactNode } from 'react'
import { Message } from '@arco-design/web-react'
import { parseContent, parseBlankContent, codeTokens, containsImage, type ContentNode } from '@qanda/content-format'
import './rich-content.css'
import { QuestionImages } from './question-images'

const Formula = lazy(() => import('./markdown-formula'))

function openAnchor(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault()
  const article = event.currentTarget.closest<HTMLElement>('.rich-content')
  if (!article) return
  let name = event.currentTarget.hash.slice(1)
  try { name = decodeURIComponent(name) } catch { return }
  const target = name ? Array.from(article.querySelectorAll<HTMLElement>('[data-anchor]'))
    .find(element => element.dataset.anchor === name) : article
  target?.focus({ preventScroll: true })
  target?.scrollIntoView({ block: 'start' })
}

export function RichContent({ text = '', format = 'PLAIN_TEXT', codeLanguage, blanks, assetIds }: { text?: string; format?: string; codeLanguage?: string; blanks?: string[]; assetIds?: string[] }) {
  const nodes = codeLanguage ? [{ tag: 'pre', children: codeTokens(text, codeLanguage), raw: text, language: codeLanguage }] : blanks ? parseBlankContent(text, format) : parseContent(text, format, format === 'DOCUMENT')
  const used = new Set<string>()
  const render = (items: ContentNode[]): ReactNode => items.map((item, index) => {
    if (item.text !== undefined) return item.text
    if (item.tag === 'img') return <img key={index} src={item.src} title={item.title} alt={item.children?.[0]?.text || ''} loading="lazy" referrerPolicy="no-referrer" />
    if (item.tex) return <Suspense key={index} fallback={item.children?.[0]?.text}><Formula tex={item.tex} display={item.display} /></Suspense>
    if (item.assetId && assetIds?.includes(item.assetId)) {
      used.add(item.assetId)
      return <QuestionImages key={index} ids={[item.assetId]} inlineAlt={item.children?.[0]?.text || '题目插图'} />
    }
    if (item.blankIndex !== undefined) return <input className="rich-blank" key={index} aria-label="填写空白处" value={blanks?.[item.blankIndex] || ''} readOnly />
    const children = render(item.children || [])
    if (item.tag === 'pre') return <div className="rich-code" key={index}><div className="rich-code-bar"><span>{item.language || 'text'}</span><button type="button" onClick={() => navigator.clipboard.writeText(item.raw || '').then(() => Message.success('代码已复制'), () => Message.error('复制失败，请选择代码后复制'))}>复制</button></div><pre tabIndex={0}><code>{children}</code></pre></div>
    if (item.tag === 'table') return <div className="rich-table" key={index} tabIndex={0}><table>{children}</table></div>
    const props = {
      key: index, title: item.title,
      ...(item.anchor && { 'data-anchor': item.anchor, tabIndex: -1 }),
      ...(item.token && { className: `token-${item.token}` }),
      ...(item.align && { style: { textAlign: item.align } }),
      ...(item.tag === 'a' && (item.href?.startsWith('#') ? { href: item.href, onClick: openAnchor }
        : { href: item.href, target: '_blank', rel: 'noopener noreferrer' })),
      ...(item.tag === 'ol' && { start: item.start }),
    }
    return createElement(item.tag || 'span', props, item.tag === 'br' || item.tag === 'hr' ? undefined : children)
  })
  // Rendering the tree collects real image references, excluding code examples.
  const body = render(nodes)
  const attachments = format === 'DOCUMENT' ? assetIds?.filter(id => !used.has(id)) : undefined
  return <div className="rich-content">
    {format === 'MARKDOWN' && containsImage(text) && <p role="status">正文中的图片仅显示说明文字，请使用图片附件。</p>}
    {body}
    {attachments?.map((id, index) => <p key={id}><QuestionImages ids={[id]} inlineAlt={`文档附件 ${index + 1}`} /></p>)}
  </div>
}
