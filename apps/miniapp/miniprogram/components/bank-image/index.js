const assets = require('../../repositories/question-assets.js')
const { createWxStorageAdapter } = require('../../utils/wx-storage.js')
Component({
  properties: { assetId: String, src: String, alt: String },
  data: { path: '', error: false },
  observers: { 'assetId, src'() { this.load() } },
  methods: {
    async load() {
      const { assetId: id, src } = this.properties
      this.setData({ path: '', error: false })
      if (!id) {
        if (/^https:\/\/[^\s]+$/i.test(src)) this.setData({ path: src })
        return
      }
      try {
        const [path] = await assets.load(createWxStorageAdapter(), [id])
        if (this.properties.assetId === id) this.setData({ path })
      } catch (_) { if (this.properties.assetId === id) this.setData({ error: true }) }
    },
    failed() { this.setData({ path: '', error: true }); this.ready() },
    ready() { this.triggerEvent('contentready', {}, { bubbles: true, composed: true }) },
    preview() { wx.previewImage({ current: this.data.path, urls: [this.data.path] }) }
  }
})
