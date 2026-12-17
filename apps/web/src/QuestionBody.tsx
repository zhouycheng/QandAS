import type { ReactNode } from 'react'
import { Check, CircleCheck, CircleX, Lightbulb, X } from 'lucide-react'
import { inlineImageIds } from '@qanda/content-format'
import { Content, DocumentContent } from './Content'
import type { Answer, Item, Question } from './practice'

export const questionNames: Record<Question['type'], string> = {
  SINGLE_CHOICE: '单选题', MULTIPLE_CHOICE: '多选题', TRUE_FALSE: '判断题',
  SHORT_ANSWER: '简答题', FILL_BLANK: '填空题', READING: '阅读理解', MARKDOWN: 'Markdown 文档',
}

function Analysis({ item, reading }: { item: Item; reading?: boolean }) {
  const { question: q, answer: a, outcome } = item
  const isShort = q.type === 'SHORT_ANSWER'
  const truth = (v?: boolean | null) => v == null ? '' : v ? '正确' : '错误'
  const response = a?.optionKeys?.join('、') || truth(a?.value) || a?.blanks?.map(x => x || '未填').join('、')
  const key = q.correctAnswer?.join('、') || truth(q.correctValue) || q.blanks?.map(b => b.answers.join(' / ')).join('、')
  return <section className="analysis">
    <div className="answer-line">
      {!reading && !isShort && <b className={outcome === 'CORRECT' ? 'correct' : outcome === 'WRONG' ? 'wrong' : ''}>
        {outcome === 'CORRECT' ? <><CircleCheck/>回答正确</> : outcome === 'WRONG' ? <><CircleX/>回答错误</> : '未作答'}</b>}
      {key && <span>正确答案 <strong className="correct">{key}</strong></span>}
      {!isShort && !reading && response && <span>我的答案 <strong>{response}</strong></span>}
    </div>
    {q.referenceAnswer && <><h3>参考答案</h3><Content text={q.referenceAnswer} format={q.contentFormat} assetIds={q.assetIds} attachments={false} /></>}
    {!!q.scoringPoints?.length && <><h3>得分要点</h3><ul>{q.scoringPoints.map((x,i) => <li key={i}><Content text={x} format={q.contentFormat} assetIds={q.assetIds} attachments={false}/></li>)}</ul></>}
    {q.explanation && <><h3><Lightbulb size={18} />试题详解</h3><Content text={q.explanation} format={q.contentFormat} assetIds={q.assetIds} attachments={false} /></>}
  </section>
}

type QuestionProps = {
  item: Item; onAnswer: (a: Answer) => void; reading?: boolean; disabled?: boolean
}

export function QuestionBody({ children, ...props }: QuestionProps & { children?: ReactNode }) {
  const { item, reading } = props
  if (item.question.type === 'MARKDOWN') return <>
    <DocumentContent key={item.itemId} question={item.question}/>
    {children}
  </>
  return <>
    <QuestionInputs key={item.itemId} {...props}/>
    {children}
    {item.revealed && <Analysis key={'analysis-' + item.itemId} item={item} reading={reading}/>}
  </>
}

function QuestionInputs({ item, onAnswer, reading, disabled }: QuestionProps) {
  const { question: q, answer: a, revealed } = item
  const locked = revealed || disabled
  const check = q.type === 'TRUE_FALSE'
  const multi = q.type === 'MULTIPLE_CHOICE'
  const fill = q.type === 'FILL_BLANK'
  const options = check ? [{key:'true',content:'正确'}, {key:'false',content:'错误'}] : q.options || []
  const slots = Array.from({length:q.blankCount || 0}, (_,i) =>
    (reading && revealed ? q.blanks?.[i]?.answers[0] : a?.blanks?.[i]) ?? '')
  const blank = (i: number) => <label>
    {slots.length > 1 && <small>{i + 1}</small>}
    <span className="q-blank-field">
      <span className="q-blank-measure" aria-hidden="true">{slots[i] || '\u00a0'}</span>
      <input value={slots[i] || ''} autoComplete="off" readOnly={locked} maxLength={500} aria-label={'第 ' + (i+1) + ' 空'}
        onChange={e => onAnswer({blanks:slots.map((s,j) => i === j ? e.target.value : s)})}/>
    </span>
  </label>
  // Images referenced by an option or solution belong there, not in the stem.
  const inline = inlineImageIds([q.stem, ...options.map(o => o.content), q.referenceAnswer || '', q.explanation || '', ...(q.scoringPoints || [])], q.contentFormat)
  return <>
    <div className="stem">
      <Content text={q.stem} format={q.contentFormat} blank={fill ? blank : undefined}
        assetIds={q.assetIds?.filter(id => !inline.includes(id) || q.stem.includes('asset:' + id + ')'))}/>
      {fill && slots.map((_,i) => !q.stem.includes('{{' + (i+1) + '}}') && <div className="q-blank" key={i}>{blank(i)}</div>)}
    </div>
    {q.type === 'SHORT_ANSWER' ? !reading && <textarea aria-label="我的答案" className="essay" placeholder={locked ? '本题未作答' : '在这里写下你的答案…'} rows={6}
      value={a?.text || ''} readOnly={locked} maxLength={10000} onChange={e => onAnswer({text:e.target.value})} /> :
      !fill && <div className={'choices' + (multi ? ' multi' : '')}>{options.map((o,i) => {
        const selected = check ? String(a?.value) === o.key : !!a?.optionKeys?.includes(o.key)
        const correct = revealed && (check ? String(q.correctValue) === o.key : q.correctAnswer?.includes(o.key))
        const state = correct ? 'right' : selected ? revealed ? 'miss' : 'picked' : ''
        function select() {
          if (locked) return
          const keys = a?.optionKeys ?? []
          onAnswer(check ? {value:o.key === 'true'} : {optionKeys: multi ? selected ? keys.filter(k => k !== o.key) : [...keys,o.key] : [o.key]})
        }
        return <div key={o.key} role={multi ? 'checkbox' : 'radio'} className={'choice ' + state} aria-checked={selected} aria-disabled={!!locked}
          tabIndex={locked ? -1 : 0} onClick={select} onKeyDown={e => {
            if (e.target === e.currentTarget && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); select() }
          }}>
          <span className="choice-key">{check ? String.fromCharCode(65 + i) : o.key}</span>
          <Content text={o.content} format={q.contentFormat} assetIds={q.assetIds} attachments={false} />
          <span className="choice-status" aria-hidden="true">{state && (state === 'miss' ? <X/> : <Check/>)}</span>
        </div>
      })}</div>}
  </>
}
