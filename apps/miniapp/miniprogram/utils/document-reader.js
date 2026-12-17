// 目录与阅读位置只依赖排版后的标题偏移，不把大段正文写入页面状态。
function sectionAt(offsets, top) {
  let left = 0, right = offsets.length
  while (left < right) {
    const mid = (left + right) >>> 1
    if (offsets[mid] <= top + 1) left = mid + 1
    else right = mid
  }
  return left - 1
}

function capture(offsets, height, top) {
  const section = sectionAt(offsets, top)
  const start = offsets[section] || 0
  const fraction = (top - start) / Math.max(1, (offsets[section + 1] ?? height) - start)
  return { section, fraction: Math.max(0, Math.min(1, fraction)) }
}

function restore(offsets, height, point) {
  const start = offsets[point.section] || 0
  return start + point.fraction * ((offsets[point.section + 1] ?? height) - start)
}

// 固定行高，让上千个标题的目录也只向视图发送可见区域和前后缓冲区。
const rowHeight = 46
function outlineWindow(entries, scrollTop) {
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 24)
  const rows = entries.slice(start, start + 80).map(({ title, depth, level }, i) => ({
    index: i + start, title, depth, level
  }))
  return { rows, before: start * rowHeight, after: Math.max(0, entries.length - start - rows.length) * rowHeight }
}
module.exports = { sectionAt, capture, restore, rowHeight, outlineWindow }
