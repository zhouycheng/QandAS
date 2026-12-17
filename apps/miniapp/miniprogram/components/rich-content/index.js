const { contentBlocks, documentPatches } = require('../../utils/rich-content.js')
Component({
  properties: { images: Boolean, text: { type: String, value: '' }, format: { type: String, value: 'PLAIN_TEXT' }, codeLanguage: { type: String, value: '' }, blanks: { type: null, value: null }, disabled: { type: Boolean, value: false }, managedKeyboard: { type: Boolean, value: false } },
  data: { blocks: [], links: [], measured: [] },
  observers: {
    'text, format, codeLanguage, blanks, images'(text, format, language, blanks, images) {
      const { outline, blocks, links } = contentBlocks(typeof text === 'string' ? text : '', format || 'PLAIN_TEXT', language, Array.isArray(blanks) ? blanks : null, images)
      this.outline = outline
      const content = { measured: [], blocks, links }
      const patches = documentPatches(content)
      const render = index => {
        if (this.renderContent !== render) return
        if (index < patches.length) return this.setData(patches[index], () => render(index + 1))
        this.renderContent = null
        this.triggerEvent('contentready', {}, { bubbles: true, composed: true })
      }
      this.renderContent = render
      render(0)
    }
  },
  lifetimes: { detached() { this.renderContent = null; this.focusedBlankIndex = null; this.blankQuery = null } },
  methods: {
    noop() {},
    inputBlank(event) {
      const index = Number(event.currentTarget.dataset.index)
      const value = event.detail.value
      this.setData({ ['measured[' + index + ']']: value }, () => {
        if (this.focusedBlankIndex === index) this.measureFocusedBlank()
      })
      this.triggerEvent('blankinput', { index, value })
    },
    focusBlank(event) {
      this.focusedBlankIndex = Number(event.currentTarget.dataset.index)
      this.blankRect = null
      this.triggerEvent('blankfocus')
      this.measureFocusedBlank()
    },
    measureFocusedBlank() {
      if (!this.properties.managedKeyboard) return
      const index = this.focusedBlankIndex
      const query = this.createSelectorQuery()
      this.blankQuery = query
      query.select('.rich-content').boundingClientRect()
      query.select('#rich-blank-' + index).boundingClientRect()
      query.exec(rects => {
        if (this.blankQuery !== query || this.focusedBlankIndex !== index || !rects || !rects[0] || !rects[1]) return
        this.blankQuery = null
        const offsetTop = rects[1].top - rects[0].top
        const height = rects[1].height
        // 只有换行或字号变化才需要重新判断输入框是否被键盘遮住。
        if (this.blankRect && this.blankRect.offsetTop === offsetTop && this.blankRect.height === height) return
        this.blankRect = { offsetTop, height }
        this.triggerEvent('blankfocus', this.blankRect)
      })
    },
    blurBlank(event) {
      if (event && Number(event.currentTarget.dataset.index) !== this.focusedBlankIndex) return
      this.focusedBlankIndex = null
      this.blankQuery = null
      this.triggerEvent('blankblur')
    },
    keyboardHeight(event) { this.triggerEvent('blankkeyboard', event.detail) },
    selectText() { this.triggerEvent('textselection', {}, { bubbles: true, composed: true }) },
    copyCode(event) { const block = this.data.blocks[event.currentTarget.dataset.index]; wx.setClipboardData({ data: block.raw, fail: () => wx.showToast({ title: '复制失败，请重试', icon: 'none' }) }) },
    activateLink(event) {
      const { href, title } = event.currentTarget.dataset
      if (!href) return wx.showModal({ title: '注释', content: title, showCancel: false })
      if (!href.startsWith('#')) return wx.setClipboardData({ data: href })
      let target = href.slice(1)
      try { target = decodeURIComponent(target) } catch (_) { /* 保留原始锚点 */ }
      const block = this.data.blocks.find(item => item.anchor === target)
      if (!block) return wx.showToast({ title: '未找到文档位置', icon: 'none' })
      const source = this.data.text
      const query = this.createSelectorQuery()
      query.select('#rich-block-' + block.index).boundingClientRect()
      query.exec(rects => {
        if (source === this.data.text && rects && rects[0]) this.triggerEvent('anchorjump', { top: rects[0].top }, { bubbles: true, composed: true })
      })
    },
    copyLink(event) { wx.setClipboardData({ data: this.data.links[event.currentTarget.dataset.index] }) }
  }
})
