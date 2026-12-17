import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpToLine, ChevronDown, ListTree } from 'lucide-react'
import { documentOutline, type ContentNode } from '@qanda/content-format'
import { Modal } from './Modal'

export function scrollDocumentTarget(target: HTMLElement) {
  const preview = target.closest<HTMLElement>('.find-preview')
  if (!preview) {
    target.scrollIntoView({ block: 'start' })
    return
  }
  // Only move the preview. Scrolling the outer dialog would hide the toolbar behind its header.
  const bar = preview.querySelector<HTMLElement>('.doc-nav')
  preview.scrollTop = target.matches('.q-document') ? 0 :
    preview.scrollTop + target.getBoundingClientRect().top - preview.getBoundingClientRect().top - (bar?.offsetHeight ?? 0) - 12
}

export function DocumentOutline({ nodes }: { nodes: ContentNode[] }) {
  const entries = useMemo(() => documentOutline(nodes), [nodes])
  const bar = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const destination = useRef<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  useLayoutEffect(() => {
    const header = bar.current
    const article = header?.closest<HTMLElement>('.q-document')
    if (!header || !article) return
    // Search previews scroll inside the modal, while collection details scroll with it.
    const scroller = article.closest('.find-preview, dialog')
    const topBar = scroller?.matches('dialog') ? scroller.querySelector('.modal-shell > header') : null
    const scrollTarget = scroller || window
    const viewport = scroller || document.scrollingElement
    const headings = Array.from(article.querySelectorAll<HTMLElement>('[data-section]'))
    function update() {
      const rect = header!.getBoundingClientRect()
      if (!rect.height) return
      const line = rect.bottom + 20
      if (viewport && viewport.scrollTop > 0 && viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 1) {
        // A short final section cannot be aligned with the top of the viewport.
        const focused = document.activeElement
        const index = focused instanceof HTMLElement && focused.matches('[data-section]') ? headings.indexOf(focused) : -1
        setActive(index >= 0 && headings[index].getBoundingClientRect().top >= rect.bottom ? index : headings.length - 1)
        return
      }
      let lo = 0, hi = headings.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (headings[mid].getBoundingClientRect().top <= line) lo = mid + 1
        else hi = mid
      }
      setActive(Math.max(0, lo - 1))
    }
    function measure() {
      if (topBar) article!.style.setProperty('--top', topBar.clientHeight + 'px')
      update()
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    observer?.observe(article)
    if (topBar) observer?.observe(topBar)
    scrollTarget.addEventListener('scroll', update, { passive: true })
    return () => {
      scrollTarget.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [entries])

  useEffect(() => {
    if (open) {
      const menu = list.current
      const current = menu?.querySelector<HTMLElement>('[aria-current]')
      if (menu && current) menu.scrollTop = current.getBoundingClientRect().top - menu.getBoundingClientRect().top - (menu.clientHeight - current.offsetHeight) / 2
    } else if (destination.current) {
      // The modal has released its focus trap and the page is scrollable again.
      destination.current.focus({ preventScroll: true })
      scrollDocumentTarget(destination.current)
      destination.current = null
    }
  }, [open])

  if (!entries.length) return null
  function jump(index: number) {
    destination.current = bar.current?.closest('article')?.querySelectorAll<HTMLElement>('[data-section]')[index] ?? null
    setActive(index)
    setOpen(false)
  }
  function top() {
    const article = bar.current?.closest('article')
    if (article) scrollDocumentTarget(article)
    setActive(0)
  }
  return <div className="doc-nav" ref={bar}>
    <button type="button" className="doc-toggle" aria-label="文档目录" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <ListTree size={18}/>目录<ChevronDown size={14}/><span>{entries[active]?.title}</span>
    </button>
    <button type="button" className="doc-top" aria-label="回到文档顶部" title="回到文档顶部" onClick={top}><ArrowUpToLine size={17}/></button>
    {open && <Modal title="文档目录" onClose={() => setOpen(false)} width={520}>
      <nav className="doc-outline" ref={list} aria-label="文档章节">
        {entries.map((entry, index) =>
          <button type="button" key={entry.anchor} data-level={entry.level}
            style={{ paddingInlineStart: 12 + entry.depth * 18 }} className={entry.depth === 0 ? 'doc-root' : ''}
            aria-current={active === index ? 'location' : undefined} onClick={() => jump(index)}>
            {entry.title}
          </button>)}
      </nav>
    </Modal>}
  </div>
}
