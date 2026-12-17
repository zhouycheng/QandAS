const MarkdownIt = require('markdown-it')
const { delimited, splitPlainLegacy, splitPlain } = require('./formulas.js')
const Prism = require('prismjs')
require('prismjs/components/prism-c')
require('prismjs/components/prism-cpp')
require('prismjs/components/prism-java')
require('prismjs/components/prism-python')
require('prismjs/components/prism-typescript')
require('prismjs/components/prism-sql')
require('prismjs/components/prism-json')
require('prismjs/components/prism-bash')

const { documentMarkdown, headingAnchors } = require('./document.js')
const documentParser = documentMarkdown()
const markdown = new MarkdownIt({ html: false, breaks: true, linkify: false, typographer: false, maxNesting: 20 })
markdown.validateLink = value => /^https:\/\/[^\s]+$/i.test(value)
function bankImage(state, silent) {
  if (!state.src.startsWith('![', state.pos)) return false
  const match = /^!\[([^\]\n]*)\]\(asset:([A-Za-z0-9_.-]+)\)/.exec(state.src.slice(state.pos, state.posMax))
  if (!match) return false
  if (!silent) {
    const token = state.push('bank_image', '', 0)
    token.content = match[1]
    token.meta = { assetId: match[2] }
  }
  state.pos += match[0].length
  return true
}
function formulaToken(state, silent) {
  if (!state.env.formulas || state.src[state.pos] !== '$') return false
  const value = delimited(state.src.slice(0, state.posMax), state.pos)
  if (!value) return false
  if (!silent) state.push('formula', '', 0).meta = value
  state.pos += value.children[0].text.length
  return true
}
for (const parser of [markdown, documentParser]) {
  parser.inline.ruler.before('image', 'bank_image', bankImage)
  parser.inline.ruler.before('text', 'formula', formulaToken)
}
const TEACHING_SECTIONS = ['结论', '核心知识点', '解题过程', '记忆方法', '易错题型']
const LANGUAGES = ['c', 'cpp', 'java', 'python', 'javascript', 'typescript', 'sql', 'json', 'html', 'css', 'bash', 'text']
const aliases = { js: 'javascript', ts: 'typescript', py: 'python', 'c++': 'cpp', shell: 'bash', sh: 'bash', html: 'markup', text: 'plain', plaintext: 'plain' }
const cache = new Map()
const node = (tag, children, extra) => Object.assign({ tag, children }, extra || {})
const literal = text => ({ text })

function codeTokens(value, language) {
  const name = Object.prototype.hasOwnProperty.call(aliases, language) ? aliases[language] : language
  const grammar = Object.prototype.hasOwnProperty.call(Prism.languages, name) && Prism.languages[name]
  if (!grammar || typeof grammar !== 'object' || value.length > 12000) return [literal(value)]
  const convert = tokens => tokens.map(token => typeof token === 'string' ? literal(token) : node('span', convert(Array.isArray(token.content) ? token.content : [token.content]), { token: token.type }))
  return convert(Prism.tokenize(value, grammar))
}

function parseContent(source, format = 'PLAIN_TEXT', formulas = false) {
  const text = String(source == null ? '' : source)
  const document = format === 'DOCUMENT'
  if (!document && format !== 'MARKDOWN') return [node('p', formulas ? splitPlain(text) : [literal(text)])]
  const key = format + ':' + formulas + ':' + text
  if (cache.has(key)) return cache.get(key)
  const root = [], stack = [root]
  function append(tokens) {
    for (const token of tokens) {
      const children = stack[stack.length - 1]
      if (token.type === 'inline') { append(token.children || []); continue }
      if (token.type === 'formula') { children.push(token.meta); continue }
      if (!document && formulas && token.type === 'text') {
        // Markdown has already consumed escapes; only infer bare scripts here.
        children.push(...splitPlainLegacy(token.content))
        continue
      }
      if (token.type === 'bank_image') {
        children.push(node('span', [literal(token.content)], { assetId: token.meta.assetId }))
        continue
      }
      if (token.type === 'image') {
        const src = token.attrGet('src')
        if (document && /^https:\/\//i.test(src)) {
          children.push(node('img', [literal(token.content)], { src, title: token.attrGet('title') || undefined }))
        } else children.push(literal(token.content))
        continue
      }
      if (token.type === 'footnote_ref') {
        const number = token.meta.id + 1
        children.push(node('sup', [node('a', [literal('[' + number + ']')], { href: '#fn-' + number })]))
        continue
      }
      if (token.type === 'footnote_block_open') { children.push(node('hr', [])); token.tag = 'ol' }
      if (token.type === 'footnote_open') token.tag = 'li'
      if (token.type === 'fence' || token.type === 'code_block') {
        const language = (token.info || '').trim().split(/\s+/)[0].toLowerCase()
        children.push(node('pre', codeTokens(token.content, language), { language: LANGUAGES.includes(language) || Object.prototype.hasOwnProperty.call(aliases, language) ? language : 'text', raw: token.content }))
      } else if (token.type === 'code_inline') children.push(node('code', [literal(token.content)]))
      else if (document && token.type === 'softbreak') children.push(literal('\n'))
      else if (token.type === 'softbreak' || token.type === 'hardbreak') children.push(node('br', []))
      else if (token.type === 'hr') children.push(node('hr', []))
      else if (token.nesting === 1) {
        const allowed = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 's', 'blockquote', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'sup', 'sub', 'mark', 'u', 'ins', 'kbd', 'abbr', 'dl', 'dt', 'dd', 'code']
        const tag = allowed.includes(token.tag) ? token.tag : 'span'
        const value = node(tag, [])
        if (tag === 'a') value.href = token.attrGet('href') || ''
        if (tag === 'ol') value.start = token.attrGet('start') == null ? 1 : Number(token.attrGet('start'))
        if (token.type === 'footnote_open') value.anchor = 'fn-' + (token.meta.id + 1)
        if (token.attrGet('title')) value.title = token.attrGet('title')
        if (document && (tag === 'th' || tag === 'td')) {
          const align = /^text-align:(left|right|center)$/.exec(token.attrGet('style'))
          if (align) value.align = align[1]
        }
        children.push(value); stack.push(value.children)
      } else if (token.nesting === -1) stack.pop()
      else if (token.content) children.push(literal(token.content))
    }
  }
  append((document ? documentParser : markdown).parse(text, { formulas }))
  if (document) headingAnchors(root, plainText)
  if (text.length > 10000) return root
  // Bound cached ASTs; large banks are rendered one visible question at a time.
  if (cache.size >= 64) cache.delete(cache.keys().next().value)
  cache.set(key, root)
  return root
}

function plainText(nodes) { return nodes.map(value => value.text === undefined ? plainText(value.children || []) : value.text).join('') }
// Pasted relative images have no source site in a bank. Keep the caption in the
// navigation label without displaying a long URL or rewriting inline code.
function outlineLabel(nodes) {
  return nodes.map(item => {
    if (item.text !== undefined) return item.text.replace(/!\[([^\]\n]*)\]\(\.{0,2}\/[^)\n]*\)/g, '$1')
    if (item.tag === 'code' || item.tex) return plainText(item.children)
    return outlineLabel(item.children || [])
  }).join('')
}

// Use actual ancestors for indentation, including documents that skip heading levels.
function documentOutline(nodes) {
  const entries = [], parents = []
  function visit(items) {
    for (const item of items) {
      if (/^h[1-6]$/.test(item.tag)) {
        const level = Number(item.tag[1])
        const title = (outlineLabel(item.children).trim() || plainText(item.children).trim()).replace(/\s+/g, ' ')
        if (!title) continue
        while (parents.length && parents[parents.length - 1] >= level) parents.pop()
        entries.push({ level, depth: parents.length, title, anchor: item.anchor })
        parents.push(level)
      } else if (item.children && item.tag !== 'pre') visit(item.children)
    }
  }
  visit(nodes)
  return entries
}
function inlineImageIds(strings, format) {
  const ids = new Set()
  function visit(nodes) { for (const item of nodes) { if (item.assetId) ids.add(item.assetId); if (item.children) visit(item.children) } }
  if (format === 'MARKDOWN' || format === 'DOCUMENT') for (const text of strings) if (text && text.includes('](asset:')) visit(parseContent(text, format, format === 'DOCUMENT'))
  return [...ids]
}
// Distinguish repeated IDs in prose from literal examples in code or escaped Markdown.
function rewriteInlineImages(source, format, resolve) {
  if (!source.includes('](asset:')) return source
  let prefix = 'QandaImage'
  while (source.includes(prefix)) prefix += 'X'
  const ids = []
  const marked = source.replace(/!\[([^\]\n]*)\]\(asset:([A-Za-z0-9_.-]+)\)/g, (_, alt, id) =>
    '![' + alt + '](asset:' + prefix + (ids.push(id) - 1) + ')')
  const live = new Set(inlineImageIds([marked], format))
  return marked.replace(new RegExp(prefix + '(\\d+)', 'g'), (key, index) =>
    live.has(key) ? resolve(ids[index]) : ids[index])
}
function parseBlankContent(source, format, formulas = false) {
  let prefix = 'QandaBlankSlot'
  while (source.includes(prefix)) prefix += 'X'
  const pattern = new RegExp(prefix + '(\\d+)EndMarker', 'g')
  const marked = source.replace(/\{\{(\d+)\}\}/g, (match, number, offset) => source[offset - 1] === '\\' ? match : `${prefix}${number}EndMarker`)
  const split = text => {
    const parts = []; let cursor = 0
    text.replace(pattern, (match, number, offset) => { if (offset > cursor) parts.push(literal(text.slice(cursor, offset))); parts.push(node('span', [], { blankIndex: Number(number) - 1 })); cursor = offset + match.length; return match })
    if (cursor < text.length) parts.push(literal(text.slice(cursor)))
    return parts
  }
  const convert = nodes => nodes.flatMap(value => {
    // Preserve editable slots even in an old formula containing a blank marker.
    if (value.tex && value.tex.includes(prefix)) return split(value.children[0].text)
    if (value.tag === 'pre') {
      const slots = split(value.raw).filter(part => part.blankIndex !== undefined)
      const raw = value.raw.replace(pattern, (_, number) => `{{${number}}}`)
      const code = { ...value, raw, children: codeTokens(raw, value.language) }
      // Older packages may place markers in examples; their inputs sit after the code.
      return slots.length ? [code, node('p', [literal('作答：'), ...slots])] : [code]
    }
    return value.text === undefined ? [{ ...value, children: convert(value.children || []) }] : split(value.text)
  })
  return convert(parseContent(marked, format, formulas))
}
function containsImage(source) {
  const visit = tokens => tokens.some(token => token.type === 'image' || token.children && visit(token.children))
  return visit(markdown.parse(String(source || ''), {}))
}
function validateTeachingSections(source, format) {
  if (format !== 'MARKDOWN') {
    const headings = String(source).split('\n').map(line => line.trim().replace(/[：:]$/, '')).filter(line => TEACHING_SECTIONS.includes(line))
    return headings.join('|') === TEACHING_SECTIONS.join('|')
  }
  const tokens = markdown.parse(source, {})
  const sections = []
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'heading_open') continue
    const title = tokens[i + 1].content.trim()
    if (!TEACHING_SECTIONS.includes(title)) continue
    let end = i + 3
    while (end < tokens.length && tokens[end].type !== 'heading_open') end++
    if (!tokens.slice(i + 3, end).some(token => token.content.trim())) return false
    sections.push(title)
  }
  return sections.join('|') === TEACHING_SECTIONS.join('|')
}
function blankMarkers(source) {
  const text = String(source)
  const markers = [], pattern = /\{\{([^{}]*)\}\}/g
  let match
  while ((match = pattern.exec(text))) if (text[match.index - 1] !== '\\') markers.push(match[1])
  return markers
}
function contentMetadata(input) {
  const contentFormat = input.contentFormat === undefined ? (input.type === 'MARKDOWN' ? 'MARKDOWN' : 'PLAIN_TEXT') : input.contentFormat
  const presentation = input.presentation === undefined ? 'STANDARD' : input.presentation
  if (input.type === 'MARKDOWN' && contentFormat !== 'MARKDOWN') throw new Error('文档正文必须使用 Markdown')
  if (!['PLAIN_TEXT', 'MARKDOWN'].includes(contentFormat)) throw new Error('正文格式无效')
  if (!['STANDARD', 'CONCEPT', 'CODE_ANALYSIS'].includes(presentation)) throw new Error('展示方式无效，请使用普通题目、概述或代码分析')
  if (['CONCEPT', 'CODE_ANALYSIS'].includes(presentation) && !['FILL_BLANK', 'SHORT_ANSWER'].includes(input.type)) throw new Error('展示方式与作答题型不匹配')
  if (input.codeLanguage != null) throw new Error('请在 Markdown 代码围栏中指定语言')
  return { contentFormat, presentation, codeLanguage: null }
}

module.exports = { parseContent, parseBlankContent, plainText, documentOutline, inlineImageIds, rewriteInlineImages, codeTokens, containsImage, validateTeachingSections, blankMarkers, contentMetadata, TEACHING_SECTIONS, LANGUAGES }
