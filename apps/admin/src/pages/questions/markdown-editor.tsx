import { useId, useLayoutEffect, useRef } from 'react'
import { Button, Message } from '@arco-design/web-react'
import { IconImage } from '@arco-design/web-react/icon'
import { inlineImageIds } from '@qanda/content-format'
import { QuestionImages } from '../../components/question-images'
import type { QuestionContent } from '../../types/admin'

export function MarkdownEditor({ value, onChange, bankId, disabled, onBusyChange }: {
  value: QuestionContent
  onChange: (next: QuestionContent) => void
  bankId?: string
  disabled: boolean
  onBusyChange?: (delta: number) => void
}) {
  const id = useId()
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const upload = useRef<(files: File[]) => Promise<void>>(null)
  const selection = useRef({ start: 0, end: 0, scrollTop: 0, scrollLeft: 0 })
  const cursor = useRef<number | null>(null)
  const ids = value.assetIds ?? []
  const overLimit = value.stem.length > 40000

  function rememberSelection() {
    const { selectionStart, selectionEnd, scrollTop, scrollLeft } = area.current!
    selection.current = { start: selectionStart, end: selectionEnd, scrollTop, scrollLeft }
  }
  function insertImages(added: string[], assetIds: string[]) {
    if (!area.current) return
    const { start, end } = selection.current
    const links = added.map(key => `![图${assetIds.indexOf(key) + 1}](asset:${key})`).join('\n')
    // Native selection offsets refer to the textarea's LF-normalized value.
    const source = area.current.value
    const before = source.slice(0, start), after = source.slice(end)
    // A heading, table or list at the insertion point must keep its own line.
    const separator = (!before || before.endsWith('\n')) && after && !after.startsWith('\n') ? '\n\n' : ''
    const stem = before + links + separator + after
    cursor.current = start + links.length
    onChange({ ...value, stem, assetIds })
  }
  function uploadImages(files: FileList) {
    if (!bankId) return Message.warning('请先选择所属题库')
    rememberSelection()
    void upload.current?.(Array.from(files))
  }
  useLayoutEffect(() => {
    const input = area.current
    if (!input || cursor.current == null || disabled) return
    // Updating a controlled textarea can move the native caret to the end before focus returns.
    input.focus({ preventScroll: true })
    input.setSelectionRange(cursor.current, cursor.current)
    input.scrollTop = selection.current.scrollTop
    input.scrollLeft = selection.current.scrollLeft
    cursor.current = null
  }, [value.stem, disabled])

  return <div className="markdown-editor">
    <div className="markdown-tools">
      <label htmlFor={id}>Markdown 源码</label>
      <Button size="small" icon={<IconImage />} disabled={disabled || !bankId || ids.length >= 20}
        onClick={() => { rememberSelection(); picker.current?.click() }}>插入图片</Button>
    </div>
    <textarea id={id} ref={area} aria-required="true" aria-describedby={id + '-hint'} aria-invalid={overLimit}
      spellCheck={false} disabled={disabled} value={value.stem}
      placeholder={'在这里粘贴或输入 Markdown 源码，也可以直接粘贴或拖入图片。\n\n# 文档标题\n\n## 知识要点\n\n- **重点**内容'}
      onChange={event => onChange({ ...value, stem: event.target.value })}
      onPaste={event => {
        if (!event.clipboardData.files.length) return
        event.preventDefault()
        uploadImages(event.clipboardData.files)
      }}
      onDragOver={event => {
        if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.stopPropagation() }
      }}
      onDrop={event => {
        event.stopPropagation()
        if (!event.dataTransfer.files.length) return
        event.preventDefault()
        uploadImages(event.dataTransfer.files)
      }}
    />
    <div className="markdown-help" id={id + '-hint'}>
      <span>图片可粘贴或拖入。支持 PNG、JPEG、WebP，每张最多 5 MiB，共 20 张。小程序可能无法加载外链图片。{ids.length > 0 && '正文未引用的附件会显示在文末。'}</span>
      <span className={overLimit ? 'error-text' : undefined}>{value.stem.length} / 40000</span>
    </div>
    <QuestionImages ids={ids} bankId={bankId} disabled={disabled} picker={picker} uploadRef={upload}
      references={key => inlineImageIds([value.stem], 'DOCUMENT').includes(key) ? ['文档正文'] : []} onBusyChange={onBusyChange}
      onGalleryAdd={rememberSelection} onInsert={key => { rememberSelection(); insertImages([key], ids) }}
      onChange={assetIds => {
        if (assetIds.length > ids.length) insertImages(assetIds.slice(ids.length), assetIds)
        else onChange({ ...value, assetIds })
      }} />
  </div>
}
