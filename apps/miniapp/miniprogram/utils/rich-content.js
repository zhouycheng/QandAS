const { colors: theme, codeFontFamily } = require('./design-tokens.js')
const { parseContent, parseBlankContent, codeTokens, documentOutline, plainText } = require('@qanda/content-format')
const colors = { keyword: '#7c3aed', boolean: '#7c3aed', string: '#067647', char: '#067647', number: '#b45309', function: '#b45309', comment: '#667085', tag: '#0e7490', 'attr-name': '#7c3aed', 'attr-value': '#067647', property: '#0e7490', selector: '#b45309', operator: '#667085', punctuation: '#667085', 'class-name': '#b45309' }
const styles = {
  p: 'white-space:pre-wrap;margin:8px 0;',
  code: `font-family:${codeFontFamily};`,
  pre: `white-space:pre;overflow-wrap:normal;word-break:normal;font-family:${codeFontFamily};`,
  blockquote: `border-left:3px solid ${theme.line};padding-left:12px;margin:8px 0;`,
  table: 'border-collapse:collapse;min-width:100%;',
  th: `border:1px solid ${theme.line};padding:6px;`, td: `border:1px solid ${theme.line};padding:6px;`
}
const documentStyles = {
  p: 'margin:0.7em 0;line-height:1.85;',
  blockquote: `border-left:3px solid #b8ceef;background-color:#f6f9fe;color:#495a73;padding:1px 12px;margin:1em 0;`,
  ol: 'margin:.6em 0;padding-left:1.5em;', ul: 'margin:.6em 0;padding-left:1.5em;',
  li: 'margin:.25em 0;',
  a: `color:${theme.brand};text-decoration:underline;`,
  abbr: 'text-decoration:underline dotted;',
  code: `font-family:${codeFontFamily};background-color:${theme['page-bg']};border-radius:4px;padding:1px 4px;`,
  kbd: `font-family:monospace;border:1px solid ${theme.line};border-radius:4px;padding:1px 4px;`,
  mark: 'background-color:#fef08a;',
  ins: 'text-decoration:underline;', u: 'text-decoration:underline;',
  dt: 'font-weight:600;', dd: 'margin-left:1.5em;',
  hr: `border:0;border-top:1px solid ${theme.line};margin:1em 0;`,
  th: styles.th + `background-color:${theme['page-bg']};font-weight:600;`
}
const textTags = ['strong', 'em', 's', 'code', 'span', 'a', 'mark', 'ins', 'sup', 'sub', 'abbr', 'kbd', 'u']
const headingSizes = { h1: 1.55, h2: 1.35, h3: 1.2, h4: 1.1, h5: 1, h6: 0.95 }
function style(value, document) {
  const tag = value.tag
  const heading = headingSizes[tag]
  const base = heading
    ? `font-size:${document ? heading : 1}em;font-weight:600;margin:${document ? '1.15em 0 .4em' : '12px 0 6px'};`
    : (document && documentStyles[tag]) || styles[tag] || ''
  return base + (colors[value.token] ? `color:${colors[value.token]};` : '') +
    (value.continuation ? 'list-style-type:none;' : '') + (value.align ? `text-align:${value.align};` : '')
}

function richNodes(nodes, document) {
  return nodes.map(value => value.text !== undefined ? { type: 'text', text: value.text } : {
    name: ['a', 'mark', 'kbd', 'abbr'].includes(value.tag) ? 'span' : value.tag,
    attrs: { ...(value.tag === 'ol' ? { start: value.start == null ? 1 : value.start } : {}), style: style(value, document) },
    children: richNodes(value.children || [], document)
  })
}

function readingPreview(question) {
  const source = question.stem || ''
  const text = question.contentFormat === 'MARKDOWN'
    ? parseContent(source, 'MARKDOWN', true).map(node => plainText([node])).join(' ')
    : source
  const title = question.isFillBlank ? text.replace(/\{\{\d+\}\}/g, '____') : text
  return Array.from(title.trim().replace(/\s+/g, ' ')).slice(0, 100).join('')
}

// 只调整渲染片段。原题、空位编号和输入值始终独立于换行规则。
function layoutBlankParts(parts, paragraph) {
  const slots = []
  for (const [i, part] of parts.entries()) {
    if (part.blankIndex === undefined) continue
    slots.push(i)
    const before = parts[i - 1], after = parts[i + 1]
    // 将「，称为 ___。」一类短语和成对标点留在空位所在行。
    const prefix = before && before.text && before.text.match(/(?:^|[，、；。：！？ \t])([\u3400-\u9fff]{1,6}[ \t]*)$|([（【《「『“‘(\[])$/)
    if (prefix) {
      part.prefix = prefix[1] || prefix[2]
      before.text = before.text.slice(0, -part.prefix.length)
    }
    const suffix = after && after.text && after.text.match(/^[，。、；：！？）】》」』”’.,;:!?)\]]{1,3}/)
    if (suffix) {
      part.suffix = suffix[0]
      after.text = after.text.slice(part.suffix.length)
    }
  }

  // 多个独立设问各起一行。段落内的完形填空、表格和作者已有的换行保留原样。
  const separate = paragraph && slots.length > 1 && slots.every(i => /[。！？]$/.test(parts[i].suffix || '')) &&
    !parts.some(part => part.break || part.assetId || part.src || part.display)
  if (separate) {
    for (let i = slots.length - 2; i >= 0; i--) {
      const next = slots[i] + 1
      if (parts[next].text) parts[next].text = parts[next].text.trimStart()
      parts.splice(next, 0, { break: true, prompt: true })
    }
    for (let i = slots[0] - 1; i >= 0; i--) {
      const text = parts[i].text
      const intro = text && text.match(/^(.+[。！？])(?![”’」』）])[ \t]*/)
      if (!intro) continue
      parts.splice(i, 1, { text: intro[1] }, { break: true, prompt: true }, { text: text.slice(intro[0].length) })
      break
    }
  }
  return parts.filter(part => part.text !== '')
}

function contentBlocks(text, format, language, blanks, images) {
  const document = format === 'DOCUMENT'
  const nodes = language ? [{ tag: 'pre', children: codeTokens(text, language), language, raw: text }] : blanks && !document ? parseBlankContent(text, format, true) : parseContent(text, format, true)
  const blocks = [], links = []
  const isScroll = value => value.tag === 'pre' || value.tag === 'table'
  const hasScroll = value => isScroll(value) || (value.children || []).some(hasScroll)
  const hasEmbed = value => value.tex || value.blankIndex !== undefined || (images && (value.assetId || value.src)) ||
    (document && (value.href || value.anchor || value.title)) || (value.children || []).some(hasEmbed)
  function inlineParts(value) {
    const parts = []
    const inline = (entry, wrappers) => {
      if (entry.tex) { parts.push({ tex: entry.tex, raw: entry.children[0].text, display: entry.display }); return }
      if (images && (entry.assetId || entry.src)) {
        parts.push({ assetId: entry.assetId || '', src: entry.src || '', alt: (entry.children[0] || {}).text || entry.title || '题目插图' })
        return
      }
      if (entry.blankIndex !== undefined) { parts.push({ blankIndex: entry.blankIndex, value: blanks[entry.blankIndex] && blanks[entry.blankIndex].value || '' }); return }
      if (entry.tag === 'br') { parts.push({ break: true }); return }
      if (entry.text !== undefined) {
        if (document && !wrappers.length) {
          parts.push({ text: entry.text.replace(/\r?\n/g, ' ') })
          return
        }
        const lines = entry.text.split(/\r\n|\n|\r/)
        const action = document && wrappers.find(wrapper => wrapper.href || wrapper.title)
        for (let i = 0; i < lines.length; i++) {
          if (lines[i]) {
            let leaf = { ...entry, text: lines[i] }
            for (let j = wrappers.length - 1; j >= 0; j--) leaf = { ...wrappers[j], children: [leaf] }
            // 填空正文使用原生行内文字，保留前后空格。
            const part = blanks && !wrappers.length ? { text: lines[i] } : { nodes: richNodes([leaf], document) }
            if (action) Object.assign(part, { href: action.href || '', title: action.title || '' })
            parts.push(part)
          }
          if (i < lines.length - 1) parts.push({ break: true })
        }
        return
      }
      ;(entry.children || []).forEach(child => inline(child, textTags.includes(entry.tag) ? wrappers.concat(entry) : wrappers))
    }
    inline(value, [])
    const arranged = blanks && !document ? layoutBlankParts(parts, value.tag === 'p') : parts
    return arranged.map((part, index) => Object.assign({ index }, part))
  }
  function visit(value, ancestors) {
    const container = ['ol', 'ul', 'li', 'blockquote', 'dl', 'dd'].includes(value.tag)
    if (!isScroll(value) && (hasScroll(value) || container && hasEmbed(value))) {
      const context = { value, continued: false }
      ;(value.children || []).forEach((child, index) => {
        if (value.tag === 'ol') context.value = { ...value, start: (value.start == null ? 1 : value.start) + index }
        visit(child, ancestors.concat(context))
      })
      return
    }
    const collectLinks = children => children.forEach(child => { if (child.href && !links.includes(child.href)) links.push(child.href); collectLinks(child.children || []) })
    if (!document) collectLinks([value])
    let wrapped = value
    let marker = '', anchor = value.anchor || ''
    for (let i = ancestors.length - 1; i >= 0; i--) {
      const context = ancestors[i]
      if (!anchor && !context.continued && context.value.anchor) anchor = context.value.anchor
      if (context.value.tag === 'li' && !context.continued && !marker) {
        const list = ancestors[i - 1] && ancestors[i - 1].value
        marker = list && list.tag === 'ol' ? (list.start == null ? 1 : list.start) + '.' : '•'
      }
      wrapped = { ...context.value, children: [wrapped], continuation: context.value.tag === 'li' && context.continued }
      context.continued = true
    }
    const embedded = hasEmbed(value) && value.tag !== 'pre'
    const block = { index: blocks.length, tag: value.tag }
    if (anchor) block.anchor = anchor
    if (value.tag === 'pre') Object.assign(block, { raw: value.raw || '', language: value.language || 'text' })
    if (embedded && value.tag === 'table') {
      block.rows = value.children.flatMap(section => section.children).map((row, index) => ({ index, cells: row.children.map((cell, index) => ({
        index, header: cell.tag === 'th', align: cell.align || 'left', parts: inlineParts(cell)
      })) }))
    } else if (embedded) {
      const depth = ancestors.filter(context => context.value.tag === 'li' || context.value.tag === 'dd').length
      const indent = Math.max(0, depth - Number(!!marker))
      Object.assign(block, { parts: inlineParts(value), marker, heading: !!headingSizes[value.tag] && !!plainText(value.children).trim(), quoted: ancestors.some(context => context.value.tag === 'blockquote'),
        style: document ? style(value, true) + (indent ? `margin-left:${indent * 1.25}em;` : '') : '' })
      if (blanks && block.parts.some(part => part.prompt)) block.prompts = true
    } else {
      block.nodes = richNodes([wrapped], document)
    }
    blocks.push(block)
  }
  nodes.forEach(value => visit(value, []))
  // The parent owns outer spacing; Markdown keeps spacing between its paragraphs.
  const first = blocks[0] && blocks[0].nodes && blocks[0].nodes[0]
  const lastBlock = blocks[blocks.length - 1]
  const last = lastBlock && lastBlock.nodes && lastBlock.nodes[0]
  if (first && first.attrs) first.attrs.style += 'margin-top:0;'
  if (last && last.attrs) last.attrs.style += 'margin-bottom:0;'
  return document ? { blocks, links, outline: documentOutline(nodes) } : { blocks, links }
}

// 微信单次 setData 最多 1 MiB。遇到大量标题、列表项或高亮词元，按数组下标分次追加。
// 每个 UTF-16 码元至多 3 个 UTF-8 字节，另留出框架序列化空间。
function documentPatches(content) {
  const limit = 300000
  if (JSON.stringify(content).length <= limit) return [content]
  const patches = [{ ...content, blocks: [] }]
  let size = limit
  function append(path, value) {
    const length = JSON.stringify(value).length + path.length + 4
    if (length > limit && value && typeof value === 'object') {
      const array = Array.isArray(value)
      append(path, array ? [] : {})
      size = limit
      for (const key of Object.keys(value)) append(path + (array ? '[' + key + ']' : '.' + key), value[key])
      return
    }
    if (size + length > limit) { patches.push({}); size = 0 }
    patches[patches.length - 1][path] = value
    size += length
  }
  content.blocks.forEach((block, i) => append('blocks[' + i + ']', block))
  return patches
}

module.exports = { contentBlocks, documentPatches, readingPreview }
