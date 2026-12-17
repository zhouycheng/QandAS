const { sectionAt, capture, restore, rowHeight, outlineWindow } = require('../../utils/document-reader.js')
const { readingSizes } = require('../../utils/design-tokens.js')
const sizes = Object.keys(readingSizes)

Component({
  properties: {
    text: String, revision: String, paths: Array, fontSize: String,
    bookmark: { type: Object, value: null }
  },
  data: {
    top: 0, active: -1, currentTitle: '', percent: 0, hasOutline: false, scrollable: false,
    sizeIndex: 1, size: readingSizes.normal, open: false, rows: [], sheetTop: 0, before: 0, after: 0
  },
  observers: {
    'revision, text'() {
      this.layout = null
      this.resizePoint = null
      this.position = 0
      // Manual scrolls don't write back to scroll-top. Force a reset even when its last bound value was zero.
      this.setData({ top: this.data.top === 0 ? 0.01 : 0, active: -1, currentTitle: '', percent: 0,
        open: false, hasOutline: false, scrollable: false, rows: [] })
      this.scheduleLayout()
    },
    fontSize(value) {
      const index = sizes.indexOf(value)
      if (index !== -1) this.resizeText(index)
    }
  },
  lifetimes: {
    ready() { this.mounted = true; this.scheduleLayout() },
    detached() { this.mounted = false; clearTimeout(this.timer) }
  },
  pageLifetimes: {
    hide() { this.hidden = true; clearTimeout(this.timer); this.closeOutline() },
    show() { this.hidden = false; this.scheduleLayout() },
    resize() { this.scheduleLayout() }
  },
  methods: {
    getBookmark() {
      if (this.resizePoint) return this.resizePoint
      return this.layout ? capture(this.layout.offsets, this.layout.height, this.position) : this.data.bookmark
    },
    scheduleLayout() {
      if (!this.mounted || this.hidden) return
      clearTimeout(this.timer)
      const generation = this.generation = (this.generation || 0) + 1
      this.timer = setTimeout(() => this.measure(generation), 24)
    },
    measure(generation) {
      const content = this.selectComponent('#document-content')
      if (!content || content.renderContent) return
      const query = this.createSelectorQuery()
      query.select('.reader-scroll').boundingClientRect()
      query.select('.reader-body').boundingClientRect()
      query.in(content).selectAll('.rich-section').boundingClientRect()
      query.exec(results => {
        if (!this.mounted || this.hidden || this.generation !== generation || !results) return
        const [viewport, body, sections] = results
        if (!viewport || !body || !viewport.height || !sections) return
        const entries = content.outline || []
        const offsets = sections.map(rect => Math.max(0, rect.top - body.top - 12))
        const point = this.getBookmark()
        const height = body.height
        const max = Math.max(0, height - viewport.height)
        this.layout = { entries, offsets, height, max }
        this.resizePoint = null
        // Reflow can move the native viewport before the scroll event reaches the component.
        this.position = viewport.top - body.top
        const top = point ? restore(offsets, height, point) : 0
        this.move(top, { hasOutline: !!entries.length, scrollable: max > 1 })
      })
    },
    move(value, patch = {}, selected) {
      const { max, entries, offsets } = this.layout
      const top = Math.max(0, Math.min(value, max))
      if (Math.abs(this.position - top) > 1) patch.top = this.data.top === top ? top + 0.01 : top
      this.position = top
      const percent = max ? Math.round(top / max * 100) : 0
      // Several short final sections may share the last possible scroll position.
      const atEnd = max > 1 && max - top < 1
      const active = selected ?? (atEnd ? entries.length - 1 : Math.max(0, sectionAt(offsets, top)))
      if (active !== this.data.active) {
        patch.active = active
        patch.currentTitle = entries[active] ? entries[active].title : ''
      }
      if (percent !== this.data.percent) patch.percent = percent
      if (Object.keys(patch).length) this.setData(patch)
    },
    onScroll(event) {
      if (!this.layout) return
      const top = Math.max(0, event.detail.scrollTop)
      if (Math.abs(top - this.position) < 1) return
      this.position = top
      this.move(this.position)
    },
    goTop() { if (this.layout) this.move(0) },
    followLink(event) {
      const layout = this.layout
      if (!layout) return
      this.createSelectorQuery().select('.reader-scroll').boundingClientRect(rect => {
        if (rect && this.mounted && layout === this.layout) this.move(this.position + event.detail.top - rect.top - 12)
      }).exec()
    },
    openOutline() {
      if (!this.layout || !this.layout.entries.length) return
      const sheetTop = Math.max(0, (this.data.active - 3) * rowHeight)
      this.setData({ open: true, sheetTop, ...outlineWindow(this.layout.entries, sheetTop) })
    },
    scrollOutline(event) {
      if (!this.data.open || !this.layout) return
      const top = Math.max(0, event.detail.scrollTop)
      const relative = top - this.data.before
      if ((relative < 12 * rowHeight && this.data.before) || (relative > 42 * rowHeight && this.data.after)) {
        this.setData(outlineWindow(this.layout.entries, top))
      }
    },
    closeOutline() { if (this.data.open) this.setData({ open: false }) },
    selectHeading(event) {
      const index = Number(event.currentTarget.dataset.index)
      const offset = this.layout && this.layout.offsets[index]
      if (offset == null) return
      this.move(offset, { open: false }, index)
    },
    adjustSize(event) { this.resizeText(this.data.sizeIndex + Number(event.currentTarget.dataset.step)) },
    resizeText(index) {
      if (!sizes[index] || this.data.sizeIndex === index) return
      this.resizePoint = this.getBookmark()
      this.setData({ sizeIndex: index, size: readingSizes[sizes[index]] }, () => this.scheduleLayout())
    }
  }
})
