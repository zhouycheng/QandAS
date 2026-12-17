import katex from 'katex'
import 'katex/dist/katex.min.css'

export default function MathFormula({ tex, display }: { tex: string; display?: boolean }) {
  const html = katex.renderToString(tex, {
    displayMode: display, throwOnError: false, trust: false, maxSize: 16, maxExpand: 500,
  })
  return <span className="formula" dangerouslySetInnerHTML={{ __html: html }} />
}
