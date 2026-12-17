import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export function Modal({ title, onClose, width = 480, children }: {
  title: string; onClose?: () => void; width?: number; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return createPortal(
    <dialog ref={ref} className="modal" aria-label={title} style={{ width }}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); onClose?.() }}
      onClick={e => { if (e.target === ref.current) onClose?.() }}>
      <div className="modal-shell">
        <header><h2>{title}</h2>{onClose && <button type="button" className="icon-btn" aria-label="关闭" onClick={onClose}><X /></button>}</header>
        <div className="modal-content">{children}</div>
      </div>
    </dialog>, document.body)
}
