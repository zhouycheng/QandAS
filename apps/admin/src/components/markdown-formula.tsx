import { memo, useLayoutEffect, useRef } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

export default memo(function MarkdownFormula({ tex, display }: { tex: string; display?: boolean }) {
  const node = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    katex.render(tex, node.current!, { displayMode: display, throwOnError: false, trust: false, maxSize: 16, maxExpand: 500 })
  }, [tex, display])
  return <span className={display ? 'markdown-formula-block' : 'markdown-formula'} ref={node} />
})
