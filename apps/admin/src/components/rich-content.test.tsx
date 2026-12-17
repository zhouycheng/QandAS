import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { RichContent } from './rich-content'
import { QuestionContentView } from '../pages/questions/question-content-view'
import { GatewayProvider } from '../gateways/gateway-context'
import { HttpAdminContentGateway } from '../gateways/http-admin-gateway'
import { cleanDraft, createQuestionContent } from '../lib/question-content'
import { parseImportFile } from '../lib/question-bank-file'
import codeExample from '../../../../docs/question-bank-import/examples/code-content.json'

describe('safe content and review preview', () => {
  it('文档仅在末尾追加没有正文引用的图片，代码示例不会占用附件', () => {
    const question = { ...createQuestionContent('MARKDOWN'), assetIds: ['diagram', 'appendix', 'example'] }
    const preview = (stem: string) => renderToStaticMarkup(
      <GatewayProvider gateway={new HttpAdminContentGateway()}>
        <QuestionContentView question={{ ...question, stem }} />
      </GatewayProvider>
    )
    const mixed = preview('> ![流程图](asset:diagram)\n\n`![示例](asset:example)`\n\n正文结束')
    expect(mixed.match(/流程图/g)).toHaveLength(1)
    expect(mixed).toContain('<code>![示例](asset:example)</code>')
    expect(mixed.match(/文档附件/g)).toHaveLength(2)
    expect(mixed.indexOf('文档附件 1')).toBeGreaterThan(mixed.indexOf('正文结束'))
    expect(preview('未引用图片').match(/文档附件/g)).toHaveLength(3)
    expect(preview('![图1](asset:diagram) ![图2](asset:appendix) ![图3](asset:example)')).not.toContain('文档附件')
  })
  it('文档实时预览显示扩展语法并屏蔽危险内容，各阶段均无答题控件', () => {
    const question = { ...createQuestionContent('MARKDOWN'), stem: [
      '# 文档标题', '[跳转](#文档标题) [^1]', '- [x] ==重点== {{1}} H~2~O <kbd>Enter</kbd>',
      '| 表头 | 值 |\n| --- | ---: |\n| A | 1 |', '![示意图](https://example.test/p.png "注释")',
      '<script>danger()</script> [bad](javascript:bad)', '[^1]: 脚注',
    ].join('\n\n') }
    for (const stage of ['answer', 'feedback', 'review'] as const) {
      const html = renderToStaticMarkup(<QuestionContentView question={question} stage={stage} />)
      expect(html).toContain('data-anchor="文档标题"')
      expect(html).toContain('data-anchor="fn-1"')
      expect(html).toContain('<mark>重点</mark>')
      expect(html).toContain('<sub>2</sub>')
      expect(html).toContain('<kbd>Enter</kbd>')
      expect(html).toContain('text-align:right')
      expect(html).toContain('https://example.test/p.png')
      expect(html).toContain('no-referrer')
      expect(html).toContain('{{1}}')
      expect(html).not.toMatch(/<input|<script>|href="javascript:|选项与答案|答案解析/)
    }
  })
  it('keeps mixed source formats when saving a legacy reading group', () => {
    const child = { type: 'TRUE_FALSE' as const, stem: '旧小题', options: [], correctAnswer: ['TRUE'], explanation: '' }
    const draft = cleanDraft({ ...createQuestionContent('READING'), contentFormat: undefined, subQuestions: [
      { ...child, id: 'old' }, { ...child, id: 'rich', contentFormat: 'MARKDOWN' },
    ] })
    expect(draft.contentFormat).toBe('PLAIN_TEXT')
    expect(draft.subQuestions?.map(q => q.contentFormat)).toEqual(['PLAIN_TEXT', 'MARKDOWN'])
    expect(cleanDraft(createQuestionContent()).contentFormat).toBe('MARKDOWN')
  })
  it('places answer lines in prose and keeps demonstration code intact', () => {
    const html = renderToStaticMarkup(<RichContent format="MARKDOWN" text={'程序输出 {{1}}。\n\n```js\nconsole.log(1 + 2)\n```'} blanks={['3']} />)
    expect(html).toContain('value="3"')
    expect(html).not.toContain('{{1}}')
    expect(html.match(/<input/g)).toHaveLength(1)
    expect(html.slice(html.indexOf('<pre'), html.indexOf('</pre>'))).not.toContain('<input')
  })
  it('renders code as nodes, escapes HTML and exposes only HTTPS links', () => {
    const html = renderToStaticMarkup(<RichContent format="MARKDOWN" text={'<script>alert(1)</script>\n\n```html\n<img onerror="alert(1)">\n```\n\n[x](javascript:alert(1)) [站点](https://example.test)'} />)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img ')
    expect(html).not.toContain('href="javascript:')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('rich-code-bar')
    expect(html).toContain('token-')
  })
  it('keeps subjective references until review, with code metadata through import', () => {
    const parsed = parseImportFile(JSON.stringify(codeExample), 'bank')
    const subjective = parsed.questions.find(question => question.presentation === 'CODE_ANALYSIS' && question.type === 'SHORT_ANSWER')!
    expect(subjective.contentFormat).toBe('MARKDOWN')
    const question = { ...subjective, referenceAnswer: 'reference-secret', scoringPoints: ['point-secret'], explanation: 'explanation-secret' }
    for (const stage of ['answer', 'feedback'] as const) {
      const html = renderToStaticMarkup(<QuestionContentView question={question} stage={stage} />)
      expect(html).not.toContain('reference-secret')
      expect(html).not.toContain('point-secret')
      expect(html).not.toContain('explanation-secret')
      expect(html).toContain('不计分')
    }
    expect(renderToStaticMarkup(<QuestionContentView question={question} stage="review" />)).toContain('reference-secret')
    const long = '参'.repeat(39990) + 'END-REFERENCE'
    expect(renderToStaticMarkup(<QuestionContentView question={{ ...question, referenceAnswer: long }} stage="review" />)).toContain(long)
  })
})
