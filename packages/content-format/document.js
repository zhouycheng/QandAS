// Only expose typed nodes. Raw HTML never goes to a browser or a rich-text control.
const MarkdownIt = require('markdown-it')
const inlineTags = { b: 'strong', i: 'em', em: 'em', strong: 'strong', u: 'u', sup: 'sup', sub: 'sub', mark: 'mark', del: 's', s: 's', ins: 'ins', kbd: 'kbd', code: 'code' }

function safeInline(tokens) {
  const pending = []
  for (const token of tokens) {
    if (token.type !== 'html_inline') continue
    if (/^<br\s*\/?\s*>$/i.test(token.content)) { token.type = 'hardbreak'; continue }
    const match = /^<(\/?)([a-z]+)>$/i.exec(token.content)
    if (!match || !Object.hasOwnProperty.call(inlineTags, match[2].toLowerCase())) continue
    const tag = inlineTags[match[2].toLowerCase()]
    if (!match[1]) { pending.push({ token, tag }); continue }
    const open = pending.pop()
    if (!open || open.tag !== tag || open.token.level !== token.level || pending.length > 16) continue
    Object.assign(open.token, { nesting: 1, tag })
    Object.assign(token, { nesting: -1, tag })
  }
}

const labels = { NOTE: '备注', TIP: '提示', IMPORTANT: '重要', WARNING: '警告', CAUTION: '注意' }
function documentMarkdown() {
  const parser = new MarkdownIt({ html: true, linkify: true, maxNesting: 40 })
    .disable('html_block')
    .use(require('markdown-it-footnote'))
    .use(require('markdown-it-mark'))
    .use(require('markdown-it-ins'))
    .use(require('markdown-it-sup'))
    .use(require('markdown-it-sub'))
    .use(require('markdown-it-deflist'))
    .use(require('markdown-it-abbr'))
    .use(require('markdown-it-emoji').full, { shortcuts: {} })
  parser.validateLink = url => /^(?:https?:\/\/[^\s]+|mailto:[^\s]+|#[^\s]*)$/i.test(url)
  parser.core.ruler.push('document_inline', state => {
    const tokens = state.tokens
    tokens.forEach((token, index) => {
      if (token.type !== 'inline') return
      safeInline(token.children)
      const first = token.children[0]
      if (!first || first.type !== 'text' || !tokens[index - 2]) return
      if (tokens[index - 2].type === 'list_item_open' && /^\[[xX ]\](?:\s|$)/.test(token.content)) {
        first.content = first.content.replace(/^\[([ xX])\]/, (_, check) => check === ' ' ? '☐' : '☑')
      }
      if (tokens[index - 2].type === 'blockquote_open') {
        const alert = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i.exec(first.content)
        if (alert) first.content = labels[alert[1].toUpperCase()]
      }
    })
  })
  return parser
}

function headingAnchors(nodes, plainText, used = new Set(), next = new Map()) {
  for (const item of nodes) {
    if (/^h[1-6]$/.test(item.tag)) {
      const base = plainText(item.children).trim().toLowerCase().replace(/[!"#$%&'()*+,./:;<=>?@[\]\\^`{|}~]/g, '').replace(/\s+/g, '-')
      const slug = base || 'section'
      let anchor = slug, index = next.get(slug) || 0
      while (used.has(anchor)) anchor = slug + '-' + ++index
      next.set(slug, index)
      item.anchor = anchor
      used.add(anchor)
    } else if (item.children && item.tag !== 'pre') headingAnchors(item.children, plainText, used, next)
  }
}
module.exports = { documentMarkdown, headingAnchors }
