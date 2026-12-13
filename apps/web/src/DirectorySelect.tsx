import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, GraduationCap, Landmark, Search } from 'lucide-react'
import type { Named } from './types'

type Entry = Named & { code?: string }
type Props = {
  label:'学院'|'专业'
  items?: Entry[]
  value?: string
  disabled?: boolean
  change:(id?:string)=>void
}

export function DirectorySelect({label,items,value,disabled,change}:Props) {
  const [open,setOpen] = useState(false)
  const [query,setQuery] = useState('')
  const [cursor,setCursor] = useState<string>()
  const host = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const Icon = label==='学院' ? Landmark : GraduationCap
  const title = items?.find(item => item.id===value)?.name || '全部'+label
  const term = query.trim().toLowerCase()
  const results = term ? items?.filter(item => item.name.toLowerCase().includes(term) || item.code?.toLowerCase().includes(term)) || []
    : [{id:'',name:'全部'+label},...items || []]
  const index = Math.max(0,results.findIndex(item => item.id === (cursor ?? value ?? '')))
  const current = results[index]
  const active = current && id+'-'+current.id

  useEffect(() => {
    if (!open) return
    if (!window.matchMedia?.('(pointer:coarse)').matches) input.current?.focus()
    const outside = (event:PointerEvent) => {
      if (!host.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown',outside)
    return () => document.removeEventListener('pointerdown',outside)
  },[open])
  useEffect(() => {
    if (open && active) document.getElementById(active)?.scrollIntoView?.({block:'nearest'})
  },[open,active])

  function show() {
    setQuery('')
    setCursor(undefined)
    setOpen(true)
  }
  function dismiss() {
    setOpen(false)
    trigger.current?.focus()
  }
  function choose(item:Named) {
    change(item.id || undefined)
    dismiss()
  }
  function keys(e:KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    if (!open) {
      if (e.key==='ArrowDown' || e.key==='ArrowUp') { e.preventDefault(); show() }
      return
    }
    if (e.key==='Tab') { setOpen(false); return }
    if (e.key==='Escape') { e.preventDefault(); e.stopPropagation(); dismiss(); return }
    if (!current) return
    if (e.key==='Enter') { e.preventDefault(); choose(current); return }
    const last = results.length-1
    const target = e.key==='ArrowDown' ? Math.min(index+1,last) : e.key==='ArrowUp' ? Math.max(index-1,0)
      : e.key==='Home' ? 0 : e.key==='End' ? last : undefined
    if (target!==undefined) { e.preventDefault(); setCursor(results[target].id) }
  }
  return <div ref={host} className="directory-select" onKeyDown={keys}>
    <button ref={trigger} type="button" className="directory-trigger" disabled={disabled}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
      title={disabled ? '请先选择学院' : title} onClick={() => open ? dismiss() : show()}>
      <Icon size={18}/><span>{title}</span><ChevronDown size={16}/>
    </button>
    {open && <div className="directory-popup">
      <div className="directory-query">
        <Search size={16}/>
        <input ref={input} role="combobox" aria-label={'搜索'+label} aria-controls={id}
          aria-expanded="true" aria-autocomplete="list" aria-activedescendant={active}
          placeholder={'搜索'+label+'名称或代码'} autoComplete="off"
          value={query} onChange={e => {setQuery(e.target.value); setCursor(undefined)}}/>
      </div>
      <div role="listbox" id={id} aria-label={label}>
        {results.map(item => <div key={item.id} role="option" id={id+'-'+item.id}
          aria-selected={item.id===(value || '')} data-active={item===current}
          onMouseDown={e => e.preventDefault()} onClick={() => choose(item)}>
          <span>{item.name}</span>{item.id===(value || '') && <Check size={16}/>}
        </div>)}
      </div>
      {!items ? <p role="status">正在加载{label}…</p> :
        !results.length ? <p role="status">未找到相关{label}</p> :
        items.length===0 && <p role="status">暂无可选{label}</p>}
    </div>}
  </div>
}
