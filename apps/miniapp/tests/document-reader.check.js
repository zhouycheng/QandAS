const assert = require('node:assert/strict')
const { contentBlocks } = require('../miniprogram/utils/rich-content.js')
const { capture, restore, sectionAt, outlineWindow, rowHeight } = require('../miniprogram/utils/document-reader.js')

const source = ['# 导言', '~~~md\n# 代码中的标题\n~~~', '### **定义**', '> #### 定义', '## 小结', '#', '文末[^n]', '[^n]: 参考'].join('\n\n')
const content = contentBlocks(source, 'DOCUMENT', '', null, true)
assert.deepEqual(content.outline.map(o => [o.title, o.level, o.depth]), [
  ['导言', 1, 0], ['定义', 3, 1], ['定义', 4, 2], ['小结', 2, 1]
])
assert.deepEqual(content.blocks.filter(b => b.heading).map(b => b.anchor), ['导言', '定义', '定义-1', '小结'])
const [paragraph] = contentBlocks('已知 $x$\n求值', 'DOCUMENT', '', null, true).blocks
assert.equal(paragraph.parts[0].text, '已知 ')
assert.equal(paragraph.parts[1].tex, 'x')
assert.equal(paragraph.parts.slice(2).map(p => p.text).join(''), ' 求值')
assert.equal(sectionAt([100, 400], 30), -1)
assert.equal(restore([200, 600], 1000, capture([100, 400], 800, 50)), 100)
assert.equal(restore([], 1000, capture([], 800, 200)), 250)
assert.equal(capture([101], 300, 100.5).fraction, 0)
const long = Array.from({ length: 2000 }, (_, i) => ({ title: '第' + i + '节', level: 2, depth: 1 }))
for (const index of [0, 1000, 1999]) {
  const { rows, before, after } = outlineWindow(long, rowHeight * index)
  assert(rows.length <= 80)
  assert.equal(rows.find(row => row.index === index).title, long[index].title)
  assert.equal(before + rows.length * rowHeight + after, long.length * rowHeight)
}

let component, complete
global.Component = definition => { component = definition }
require('../miniprogram/components/document-reader/index.js')
delete global.Component
const reader = {
  ...component.methods, data: { ...component.data }, mounted: true, generation: 0,
  setData(patch, done) { Object.assign(this.data, patch); if (done) done() },
  selectComponent(id) { assert.equal(id, '#document-content'); return content },
  scheduleLayout() { this.generation++ },
  createSelectorQuery() {
    return {
      select() { return this }, boundingClientRect() {},
      in(child) { assert.equal(child, content); return this },
      selectAll(selector) { assert.equal(selector, '.rich-section'); return this },
      exec(done) { complete = done }
    }
  }
}
function measure(offsets, height, scrollTop = 0) {
  reader.measure(reader.generation)
  const top = 100 - scrollTop
  complete([{ top: 100, height: 400 }, { top, height }, offsets.map(y => ({ top: top + 12 + y }))])
}
const tap = dataset => ({ currentTarget: { dataset } })
component.observers['revision, text'].call(reader)
reader.data.bookmark = { section: 1, fraction: 0.5 }
measure([0, 100, 500, 950], 1200)
assert.equal(reader.data.top, 300)
reader.openOutline()
assert(reader.data.open && reader.data.hasOutline)
assert.deepEqual(reader.data.rows.map(r => r.depth), [0, 1, 2, 1])
reader.selectHeading(tap({ index: 2 }))
assert(!reader.data.open)
assert.equal(reader.data.top, 500)
assert.equal(reader.data.active, 2)
const original = reader.data.size
reader.adjustSize(tap({ step: 1 }))
assert(reader.data.size > original)
reader.onScroll({ detail: { scrollTop: 720 } })
measure([0, 200, 650, 1150], 1400, 720)
assert.equal(reader.data.top, 650, '字号变化时，原生滚动事件不应覆盖调整前的位置')
reader.onScroll({ detail: { scrollTop: 1000 } })
assert.equal(reader.data.currentTitle, '小结')
assert.equal(reader.data.percent, 100)
reader.goTop()
assert.equal(reader.data.top, 0)
assert.equal(reader.data.currentTitle, '导言')
reader.openOutline()
component.pageLifetimes.hide.call(reader)
assert(!reader.data.open)
component.pageLifetimes.show.call(reader)
reader.measure(reader.generation)
component.observers['revision, text'].call(reader)
complete([{ top: 0, height: 400 }, { top: 0, height: 800 }, [{ top: 0 }]])
assert.equal(reader.layout, null, '切篇后忽略旧文档的测量回调')
reader.data.bookmark = null
content.outline = []
measure([], 200)
reader.openOutline()
assert(!reader.data.hasOutline && !reader.data.open && !reader.data.scrollable)
console.log('Markdown 文档目录层级、长目录、同名跳转、字号与阅读位置恢复通过')
