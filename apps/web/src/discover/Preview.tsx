import { inlineImageIds } from '@qanda/content-format'
import { api } from '../api'
import { Content, DocumentContent } from '../Content'
import { questionNames } from '../QuestionBody'
import { fontPx, getPreferences } from '../account/preferences'
import { Status, useResource } from '../useResource'
import type { Bank, Chapter, Scope } from '../types'
import type { Question } from '../practice'

type ReadOnlyQuestion = Question & { passage?: string | null; subQuestions?: Question[] }
type Practice = (scope: Scope) => void

function Prompt({ question: q }: { question: Question }) {
  if (q.type === 'MARKDOWN') return <DocumentContent question={q}/>
  const options = q.type === 'TRUE_FALSE' ? [{ key: 'A', content: '正确' }, { key: 'B', content: '错误' }] : q.options
  const optionImages = inlineImageIds(options.map(o => o.content), q.contentFormat)
  const stemImages = inlineImageIds([q.stem], q.contentFormat)
  return <>
    <Content text={q.stem} format={q.contentFormat}
      assetIds={q.assetIds.filter(id => !optionImages.includes(id) || stemImages.includes(id))}/>
    {!!options.length && <ol className="find-options">
      {options.map(option => <li key={option.key}>
        <span>{option.key}</span>
        <Content text={option.content} format={q.contentFormat} assetIds={q.assetIds} attachments={false}/>
      </li>)}
    </ol>}
  </>
}

function ScopeAction({ question, onPractice }: { question: Question; onPractice: Practice }) {
  const { questionBankId, chapterId } = question
  const path = '/question-banks/' + encodeURIComponent(questionBankId)
  const scope = useResource<Scope>(path + (chapterId || ''), async signal => {
    if (!chapterId) {
      const bank = await api<Bank>(path, { signal })
      return { title: bank.name, questionBankId, count: bank.activeQuestionCount }
    }
    const chapters = await api<Chapter[]>(path + '/chapters', { signal })
    const chapter = chapters.find(c => c.id === chapterId)
    if (!chapter) throw Error('章节已调整，请重新搜索。')
    return { title: chapter.name, questionBankId, chapterIds: [chapterId], count: chapter.questionCount }
  })
  const data = scope.value
  if (!data) return <Status {...scope}/>
  return <div className="find-launch">
    <div>{data.title}<span>{data.count} 题</span></div>
    <button className="btn primary" onClick={() => onPractice(data)} disabled={!data.count}>
      {chapterId ? '练习本章' : '整库练习'}
    </button>
  </div>
}

export function Preview({ id, onPractice }: { id: string; onPractice: Practice }) {
  // The public endpoint omits grading fields by default. Only render the prompt and material.
  const detail = useResource(id, signal => api<ReadOnlyQuestion>('/questions/' + encodeURIComponent(id), { signal }))
  const q = detail.value
  if (!q) return <Status {...detail}/>
  const material = q.material || (q.passage ? q : undefined)
  return <>
    <article className="find-preview" style={{ fontSize: fontPx[getPreferences().fontSize] }} tabIndex={0}>
      {material && <section>
        <h3>{q.type === 'READING' && q.stem ? q.stem : '阅读材料'}</h3>
        <Content text={material.passage} format={material.contentFormat} assetIds={material.assetIds}/>
      </section>}
      {q.type === 'READING' ? q.subQuestions?.map((sub, i) => <section key={sub.id}>
        <h3>第 {i + 1} 题　{questionNames[sub.type]}</h3><Prompt question={sub}/>
      </section>) : <section><h3>{questionNames[q.type]}</h3><Prompt question={q}/></section>}
    </article>
    <ScopeAction question={q} onPractice={onPractice}/>
  </>
}
