const assert = require('node:assert/strict')
const { parseContent, parseBlankContent, plainText, codeTokens, containsImage, validateTeachingSections, blankMarkers, contentMetadata, TEACHING_SECTIONS } = require('./content-format')
const code = 'console.log("<script>alert(1)</script>");\n'
assert.equal(plainText(codeTokens(code, 'javascript')), code)
assert.equal(parseContent('```javascript\n' + code + '```', 'MARKDOWN')[0].raw, code)
assert(!JSON.stringify(parseContent('<img src=x onerror=alert(1)> [x](javascript:alert(1))', 'MARKDOWN')).includes('"href"'))
assert.equal(plainText(parseContent('**literal**', 'PLAIN_TEXT')), '**literal**')
assert(containsImage('![figure](https://example.com/a.png)'))
assert(!containsImage('```text\n![figure](image.png)\n```'))
assert(validateTeachingSections(TEACHING_SECTIONS.map(title => `### ${title}\n内容`).join('\n\n'), 'MARKDOWN'))
assert(!validateTeachingSections('```text\n' + TEACHING_SECTIONS.map(title => `### ${title}\n内容`).join('\n') + '\n```', 'MARKDOWN'))
assert.deepEqual(blankMarkers('答案 {{1}}，字面量 \\{{2}}'), ['1'])
const collectSlots = nodes => nodes.flatMap(node => node.blankIndex === undefined ? collectSlots(node.children || []) : [node.blankIndex])
const paper = parseBlankContent('程序输出 **{{1}}**。字面量 \\{{2}}\n\n```js\nconsole.log(1 + 2)\n```', 'MARKDOWN')
assert.deepEqual(collectSlots(paper), [0])
assert.equal(paper[1].raw, 'console.log(1 + 2)\n')
assert(plainText(paper).includes('{{2}}'))
assert.deepEqual(collectSlots(parseBlankContent('QandaBlankSlot {{1}} / {{2}}', 'PLAIN_TEXT')), [0, 1])
const legacy = parseBlankContent('```text\n{{1}}\n```', 'MARKDOWN')
assert.deepEqual(collectSlots(legacy[0].children), [])
assert.equal(legacy[0].raw, '{{1}}\n')
assert.deepEqual(collectSlots(legacy[1].children), [0])
assert.throws(() => contentMetadata({ type: 'SINGLE_CHOICE', presentation: 'CODE_WRITING' }))
assert.throws(() => contentMetadata({ type: 'SHORT_ANSWER', presentation: 'CODE_WRITING' }))
assert.equal(contentMetadata({ type: 'SHORT_ANSWER', presentation: 'CODE_ANALYSIS' }).presentation, 'CODE_ANALYSIS')
assert.throws(() => contentMetadata({ type: 'FILL_BLANK', presentation: 'CODE_ANALYSIS', codeLanguage: 'javascript' }))
const vm = require('node:vm')
const fs = require('node:fs')
const sandbox = { module: { exports: {} } }
vm.runInNewContext('(function(module) {\n' + fs.readFileSync(require.resolve('./dist/content-format.js'), 'utf8') + '\n})(module)', sandbox)
for (const language of sandbox.module.exports.LANGUAGES) {
  const tokens = sandbox.module.exports.codeTokens('int count = 1; // example', language)
  assert.equal(sandbox.module.exports.plainText(tokens), 'int count = 1; // example')
}
assert(sandbox.module.exports.codeTokens('int count = 1;', 'c').some(token => token.token === 'keyword'))
assert.equal(sandbox.Prism, undefined)

const formulas = nodes => nodes.flatMap(value => value.tex ? [value.tex] : formulas(value.children || []))
for (const format of ['MARKDOWN', 'PLAIN_TEXT']) {
  const text = 'H_2O、x^2、$\\frac{a_i}{\\sqrt{2}}$、$$\\sum_{i=1}^n a_i$$，user_id、`x^2`、https://example.org/a_1'
  const nodes = parseContent(text, format, true)
  assert.deepEqual(formulas(nodes), ['H_2O', 'x^2', '\\frac{a_i}{\\sqrt{2}}', '\\sum_{i=1}^n a_i'])
  assert.deepEqual(formulas(parseContent(text, format)), [])
  const mixed = parseBlankContent('$x^2$ 对应 {{1}}', format, true)
  assert.deepEqual(collectSlots(mixed), [0])
  assert.deepEqual(formulas(mixed), ['x^2'])
}
assert.deepEqual(formulas(parseContent('\\$5、`$x$`、[原文](https://example.org/a_2)\n\n```js\nx^2\n```', 'MARKDOWN', true)), [])
const { renderFormula } = require('./math-svg.js')
for (const tex of ['H_2O', '\\frac{a_i}{\\sqrt{2}}', '\\sum_{i=1}^n a_i']) {
  const svg = renderFormula(tex, true)
  assert.match(svg.xml, /<path\b/)
  assert.ok(parseFloat(svg.width) > 0 && parseFloat(svg.height) > 0)
}
assert.throws(() => renderFormula('\\invalidTeXcommand', false))

assert.deepEqual(collectSlots(parseBlankContent('$x + {{1}}$', 'MARKDOWN', true)), [0])
assert.deepEqual(formulas(parseContent('费用 $5、$10', 'PLAIN_TEXT', true)), [])

const { inlineImageIds, rewriteInlineImages } = require('./content-format')
assert.deepEqual(contentMetadata({ type: 'MARKDOWN' }), { contentFormat: 'MARKDOWN', presentation: 'STANDARD', codeLanguage: null })
assert.throws(() => contentMetadata({ type: 'MARKDOWN', contentFormat: 'PLAIN_TEXT' }))
assert.throws(() => contentMetadata({ type: 'MARKDOWN', presentation: 'CODE_ANALYSIS' }))

const lesson = [
  '# 第一节', '# 第一节', '- [x] ==已读== [^n]\n- [ ] {{1}} user_id $x^2$',
  '| 名称 | 数量 |\n| :--- | ---: |\n| 示例 | 2 |',
  '![插图][pic] [资料][ref]', '[pic]: https://example.org/image.png "图注"',
  '[ref]: https://example.org/guide', '```js\nconst id = "$x$"\n```', '[^n]: 脚注',
].join('\n\n')
const tree = parseContent(lesson, 'DOCUMENT', true)
const flatten = nodes => nodes.flatMap(item => [item, ...flatten(item.children || [])])
const all = flatten(tree)
assert.deepEqual(all.filter(item => item.anchor).map(item => item.anchor), ['第一节', '第一节-1', 'fn-1'])
assert(all.some(item => item.href === '#fn-1'))
assert(all.some(item => item.href === 'https://example.org/guide'))
assert(all.some(item => item.tag === 'img' && item.src === 'https://example.org/image.png' && item.title === '图注'))
assert(all.some(item => item.tag === 'mark'))
assert(all.some(item => item.tag === 'td' && item.align === 'right'))
assert(all.some(item => item.tag === 'pre' && item.raw === 'const id = "$x$"\n'))
assert(plainText(tree).includes('☑ 已读 [1]☐ {{1}} user_id'))
assert.deepEqual(collectSlots(tree), [])
assert.deepEqual(formulas(tree), ['x^2'])
assert.equal(JSON.stringify(sandbox.module.exports.parseContent(lesson, 'DOCUMENT', true)), JSON.stringify(tree))

const example = '![图](asset:chart)'
const literals = ['\\' + example, '`' + example + '`', '~~~\n' + example + '\n~~~', '    ' + example].join('\n\n')
const article = example + '\n\n' + literals
assert.deepEqual(inlineImageIds([literals], 'DOCUMENT'), [])
assert.deepEqual(inlineImageIds([article], 'DOCUMENT'), ['chart'])
assert.equal(rewriteInlineImages(article, 'DOCUMENT', id => 'new-' + id), '![图](asset:new-chart)\n\n' + literals)
const unsafe = parseContent('<script>alert(1)</script> <img src=x onerror=bad> [点此](javascript:alert(1)) ![图](data:text/html,bad)', 'DOCUMENT', true)
assert(!flatten(unsafe).some(item => item.href || item.src || item.tag === 'script'))
assert(plainText(unsafe).includes('<script>'))
const { documentOutline } = require('./content-format')
const headings = documentOutline(parseContent([
  '导言\n====', '### **定义**', '###### 细节', '## 定义', '~~~\n# 示例\n~~~',
  '> #### [注释](https://example.org)', '### !!!', '#', '# 结语'
].join('\n\n'), 'DOCUMENT', true))
assert.deepEqual(headings.map(h => [h.title, h.level, h.depth, h.anchor]), [
  ['导言', 1, 0, '导言'], ['定义', 3, 1, '定义'], ['细节', 6, 2, '细节'], ['定义', 2, 1, '定义-1'],
  ['注释', 4, 2, '注释'], ['!!!', 3, 2, 'section'], ['结语', 1, 0, '结语'],
])
assert.deepEqual(documentOutline(parseContent('无标题[^n]\n\n[^n]: 注释', 'DOCUMENT')), [])
assert.deepEqual(documentOutline(parseContent('## 示意图 ![](/api/image?id=10 "说明")\n\n### `![示例](/path)`', 'DOCUMENT')).map(h => h.title), ['示意图', '![示例](/path)'])
console.log('content-format checks passed')
