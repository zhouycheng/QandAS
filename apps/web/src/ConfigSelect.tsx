import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, type LucideIcon } from 'lucide-react'
import './config-select.css'

type Choice = { value: string; label: string; detail?: string }

export function ConfigSelect({ id, label, icon: Icon, choices, value, onChange }: {
  id?: string; label: string; icon: LucideIcon; choices: Choice[]; value: string; onChange: (value: string) => void
}) {
  const listId = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const open = cursor !== null
  const selected = choices.find(item => item.value === value)
  const index = Math.max(0, choices.findIndex(item => item.value === cursor))

  useLayoutEffect(() => {
    if (!open) return
    const button = trigger.current!
    const menu = list.current!
    const dialog = button.closest('dialog')
    const header = dialog?.querySelector('header')
    function position() {
      const rect = button.getBoundingClientRect()
      const above = rect.top - (header?.getBoundingClientRect().bottom ?? 0)
      const below = (dialog?.getBoundingClientRect().bottom ?? window.innerHeight) - rect.bottom
      menu.dataset.above = String(above > below)
      menu.style.maxHeight = Math.min(288, Math.max(above, below) - 14) + 'px'
    }
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setCursor(null)
    }
    position()
    menu.focus({ preventScroll: true })
    dialog?.addEventListener('scroll', position)
    window.addEventListener('resize', position)
    document.addEventListener('pointerdown', outside)
    return () => {
      dialog?.removeEventListener('scroll', position)
      window.removeEventListener('resize', position)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open])

  useLayoutEffect(() => {
    if (open) list.current?.children[index]?.scrollIntoView?.({ block: 'nearest' })
  }, [index, open])

  function dismiss() {
    setCursor(null)
    trigger.current?.focus({ preventScroll: true })
  }
  function choose(next: string) {
    if (next !== value) onChange(next)
    dismiss()
  }
  function handleKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return
    const key = event.key
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp') { event.preventDefault(); setCursor(value) }
      return
    }
    if (key === 'Tab') { dismiss(); return }
    if (key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); return }
    if (key === 'Enter' || key === ' ') { event.preventDefault(); choose(choices[index].value); return }
    const last = choices.length - 1
    const next = key === 'ArrowUp' ? Math.max(0, index - 1) : key === 'ArrowDown' ? Math.min(last, index + 1)
      : key === 'Home' ? 0 : key === 'End' ? last : undefined
    if (next !== undefined) { event.preventDefault(); setCursor(choices[next].value) }
  }

  return <div ref={root} className="config-select" onKeyDown={handleKey}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setCursor(null) }}>
    <button type="button" id={id} ref={trigger} className="config-trigger" aria-label={label}
      aria-describedby={listId + '-value'} aria-haspopup="listbox" aria-expanded={open}
      aria-controls={open ? listId : undefined} onMouseDown={event => { if (open) event.preventDefault() }}
      onClick={() => open ? dismiss() : setCursor(value)}>
      <Icon size={17} aria-hidden="true"/>
      <span id={listId + '-value'}>{selected?.label}</span>
      <ChevronDown size={16} aria-hidden="true"/>
    </button>
    {open && <div ref={list} id={listId} className="config-options" role="listbox" aria-label={label}
      tabIndex={-1} aria-activedescendant={listId + '-' + index}>
      {choices.map((item, i) => <div role="option" key={item.value} id={listId + '-' + i}
        aria-selected={item.value === value} data-active={i === index}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(item.value)}>
        <span>{item.label}</span>
        {item.value === value && <Check size={16} strokeWidth={2.5} aria-hidden="true"/>}
        {item.detail && <small>{item.detail}</small>}
      </div>)}
    </div>}
  </div>
}
