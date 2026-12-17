// 本机只记阅读状态。同步时转换为 READ，不上传作答内容。
function readMarker(questionId) {
  return { questionId, selectedKeys: [], confirmed: true, unscored: true, isCorrect: false }
}

// 列表只投影首段，避免多篇长文同时进入 setData。点开详情读取完整修订。
function documentExcerpt(stem) {
  const first = String(stem || '').trimStart().split(/\r?\n/, 1)[0].replace(/^#{1,6}\s+/, '')
  const chars = Array.from(first)
  return chars.length > 100 ? chars.slice(0, 100).join('') + '…' : first
}

module.exports = { readMarker, documentExcerpt }
