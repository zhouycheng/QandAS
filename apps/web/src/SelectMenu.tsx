import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, Search, type LucideIcon } from 'lucide-react'
import './select-menu.css'

// Leave room for the search field and six full touch targets.
const menuHeightLimit = 336

type Choice = { value: string; label: string; detail?: string; code?: string }
type SelectProps = {
  id?: string
  label?: string
  icon: LucideIcon
  choices: Choice[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  title?: string
  search?: string
  placeholder?: string
  status?: string
  filtered?: boolean
}

export function SelectMenu({ id, label, icon: Icon, choices, value, onChange, disabled, title,
  search, placeholder, status, filtered }: SelectProps) {
  const listId = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const open = cursor !== null && !disabled
  const selected = choices.find(item => item.value === value)
  const term = query.trim().toLowerCase()
  const results = term ? choices.filter(item => item.value && (item.label.toLowerCase().includes(term) ||
    item.code?.toLowerCase().includes(term))) : choices
  const index = Math.max(0, results.findIndex(item => item.value === cursor))
  const active = results[index] ? listId + '-' + index : undefined

  useLayoutEffect(() => {
    if (!open) return
    const button = trigger.current!
    const menu = popup.current!
    const dialog = button.closest('dialog')
    const header = dialog?.querySelector('header')
    const navigation = dialog ? null : document.querySelector('.site-row nav')
    const viewport = window.visualViewport
    const desiredHeight = Math.min(menu.offsetHeight, menuHeightLimit)

    function position() {
      const rect = button.getBoundingClientRect()
      const bounds = dialog?.getBoundingClientRect()
      const top = viewport?.offsetTop ?? 0
      const bottom = top + (viewport?.height ?? window.innerHeight)
      const above = rect.top - Math.max(top, header?.getBoundingClientRect().bottom ?? top)
      const navTop = navigation && getComputedStyle(navigation).position === 'fixed'
        ? navigation.getBoundingClientRect().top : bottom
      const below = Math.min(bottom, bounds?.bottom ?? navTop) - rect.bottom
      const flip = below < desiredHeight + 16 && above > below
      menu.dataset.above = String(flip)
      menu.style.maxHeight = Math.max(0, Math.min(menuHeightLimit, (flip ? above : below) - 16)) + 'px'
      const left = (bounds?.left ?? 0) + 12
      const right = (bounds?.right ?? document.documentElement.clientWidth) - 12
      const start = rect.left + menu.offsetWidth > right ? rect.right - menu.offsetWidth : rect.left
      menu.style.left = Math.max(left, Math.min(start, right - menu.offsetWidth)) - rect.left + 'px'
    }
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setCursor(null)
    }
    position()
    // Avoid opening the touch keyboard before the user chooses to search.
    const target = input.current && !window.matchMedia?.('(pointer:coarse)').matches ? input.current : list.current
    target?.focus({ preventScroll: true })
    window.addEventListener('scroll', position)
    dialog?.addEventListener('scroll', position)
    window.addEventListener('resize', position)
    viewport?.addEventListener('resize', position)
    viewport?.addEventListener('scroll', position)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('scroll', position)
      dialog?.removeEventListener('scroll', position)
      window.removeEventListener('resize', position)
      viewport?.removeEventListener('resize', position)
      viewport?.removeEventListener('scroll', position)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open, search])

  useLayoutEffect(() => {
    const box = list.current
    const item = box?.children[index] as HTMLElement | undefined
    if (!box || !item) return
    if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight
    }
  }, [index, open, query, results.length])

  function show() {
    setQuery('')
    setCursor(value)
  }
  function dismiss() {
    setCursor(null)
    trigger.current?.focus({ preventScroll: true })
  }
  function choose(next: string) {
    if (next !== value) onChange(next)
    dismiss()
  }
  function handleKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
    const key = event.key
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp') { event.preventDefault(); show() }
      return
    }
    if (key === 'Tab') { dismiss(); return }
    if (key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); return }
    if (key === 'Enter' || (key === ' ' && event.target !== input.current)) {
      event.preventDefault()
      if (results[index]) choose(results[index].value)
      return
    }
    if (!results.length || (query && (key === 'Home' || key === 'End'))) return
    const last = results.length - 1
    const next = key === 'ArrowUp' ? Math.max(0, index - 1) : key === 'ArrowDown' ? Math.min(last, index + 1)
      : key === 'Home' ? 0 : key === 'End' ? last : undefined
    if (next !== undefined) { event.preventDefault(); setCursor(results[next].value) }
  }

  return <div ref={root} className="select-field" onKeyDown={handleKey}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setCursor(null) }}>
    <button type="button" id={id} ref={trigger} className="select-trigger" aria-label={label}
      title={title ?? (filtered && !open ? selected?.label : undefined)} disabled={disabled} data-filtered={filtered}
      aria-describedby={label ? listId + '-value' : undefined} aria-haspopup="listbox" aria-expanded={open}
      aria-controls={open ? listId : undefined} onMouseDown={event => { if (open) event.preventDefault() }}
      onClick={() => open ? dismiss() : show()}>
      <Icon size={17} aria-hidden="true"/>
      <span id={listId + '-value'}>{selected?.label ?? choices[0]?.label}</span>
      <ChevronDown size={16} aria-hidden="true"/>
    </button>
    {open && <div ref={popup} className="select-popup">
      {search && <div className="select-query">
        <Search size={16} aria-hidden="true"/>
        <input ref={input} role="combobox" aria-label={'搜索'+search} aria-controls={listId}
          aria-expanded="true" aria-autocomplete="list" aria-activedescendant={active}
          placeholder={placeholder ?? '搜索'+search} autoComplete="off" value={query}
          onChange={e => { setQuery(e.target.value); setCursor('') }}/>
      </div>}
      <div ref={list} id={listId} className="select-list" role="listbox" aria-label={label ?? search}
        tabIndex={-1} aria-activedescendant={active}>
        {results.map((item, i) => <div role="option" key={item.value} id={listId + '-' + i}
          aria-selected={item.value === value} data-active={i === index}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(item.value)}>
          <span>{item.label}</span>
          {item.value === value && <Check size={16} strokeWidth={2.5} aria-hidden="true"/>}
          {item.detail && <small>{item.detail}</small>}
        </div>)}
      </div>
      {(status || !results.length) && <p role="status">{status || '未找到相关'+search}</p>}
    </div>}
  </div>
}
