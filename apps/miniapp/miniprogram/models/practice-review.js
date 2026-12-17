// 搜索和判题仍使用 Session 的完整结果。页面只接收当前页实际渲染的字段。
// 先限制总字数，避免整篇阅读材料随几十道小题重复渲染。单道长题单独占一页。
function reviewPages(items) {
  const pages = []
  let rows, length = 0
  for (const item of items) {
    const { options, searchText, assetIds, ...row } = item
    const size = JSON.stringify(row).length
    if (!rows || rows.length === 20 || length + size > 60000) {
      rows = []
      length = 0
      pages.push(rows)
    }
    rows.push(row)
    length += size
  }
  return pages
}

function reviewPage(pages, index) {
  const current = Math.max(0, Math.min(index, pages.length - 1))
  return { filteredResultItems: pages[current] || [], reviewPageIndex: current, reviewPageCount: pages.length }
}

module.exports = { reviewPages, reviewPage }
