const { readingPreview } = require('../utils/rich-content.js')

const filters = [
  { key: 'all', text: '全部错题', hint: '上次答错的客观题' },
  { key: 'repeat', text: '反复答错', hint: '累计答错至少两次' },
  { key: 'recent', text: '近 7 天', hint: '最近 7 天内练习过的错题' }
]
const sorts = [
  { key: 'urgent', text: '错次优先', hint: '答错次数多的排在前面' },
  { key: 'recent', text: '最近练习', hint: '按最后一次练习时间排列' }
]

function groupSubjects(facets) {
  const subjects = new Map()
  for (const facet of facets) {
    if (!facet.subjectId || !facet.questionBankId) continue
    const subject = subjects.get(facet.subjectId) || {
      id: facet.subjectId, name: facet.subjectName || '未命名科目', banks: [], count: 0
    }
    subject.count += facet.count
    subject.banks.push({ id: facet.questionBankId, name: facet.questionBankName || '未命名题库', count: facet.count })
    subjects.set(subject.id, subject)
  }
  return Array.from(subjects.values())
}

// 集合摘要只按客观、主观分组。分页未读完时不能把首屏题库当作全部范围。
function practiceSubjects(subjects, options, items, complete) {
  const visible = complete ? new Set(items.filter(item => item.available).map(item => item.bankId)) : null
  return subjects.filter(subject => !options.subjectId || subject.id === options.subjectId).map(subject => {
    const banks = subject.banks.filter(bank => (!options.questionBankId || bank.id === options.questionBankId) &&
      (!visible || visible.has(bank.id)))
    return { id: subject.id, name: subject.name, bankIds: banks.map(bank => bank.id) }
  }).filter(subject => subject.bankIds.length)
}

function preview(item, selected, options) {
  const stem = item.stem || ''
  const withImage = /!\[[^\]]*\]\(asset:/.test(stem)
  const math = !withImage && stem.length <= 300 && /\$[^$]+\$|\\\(|\\\[/.test(stem)
  return {
    id: item.id, bankId: item.bankId, subjectId: item.subjectId,
    source: options.questionBankId ? '' : [!options.subjectId && item.subjectName, item.bankName].filter(Boolean).join(' / '),
    typeText: item.typeText || '题目', wrongCount: item.wrongCount,
    dateText: item.dateText, date: item.dateText.replace(/^最近练习 /, ''), available: item.available !== false,
    selected: item.available !== false && selected.has(item.id), withImage, math, contentFormat: item.contentFormat,
    stem: math ? stem.replace(/\{\{\d+\}\}/g, '____') :
      readingPreview({ stem, contentFormat: item.contentFormat, isFillBlank: !!item.blankInputs }) || (withImage ? '查看题图' : '查看完整题目')
  }
}

function emptyState(subjective, filtered, summary) {
  if (filtered) return { title: '没有符合条件的题目', note: '试试其他科目或练习范围。', action: '清除筛选', target: 'reset' }
  if (subjective) return { title: '暂无待复习的主观题', note: '交卷后选择「还需复习」，题目就会出现在这里。', action: summary.total ? '查看客观错题' : '去题库练习', target: summary.total ? 'all' : 'catalog' }
  return { title: '暂无待复习的错题', note: '答错自动收录，答对自动移出。', action: summary.subjectiveCount ? '查看主观题' : '去题库练习', target: summary.subjectiveCount ? 'subjective' : 'catalog' }
}

function wrongBookView(state, data, summary, options, selected) {
  const subjective = options.chip === 'subjective'
  const subjects = groupSubjects(subjective ? summary.subjectiveFacets || [] : summary.facets || [])
  const subject = subjects.find(s => s.id === options.subjectId)
  const bank = subject && subject.banks.find(b => b.id === options.questionBankId)
  const items = data.items.map(item => preview(item, selected, options))
  const eligible = practiceSubjects(subjects, options, items, items.length > 0 && !data.hasMore && !data.loadMoreError)
  const chosen = items.filter(item => item.selected)
  const selectionSubject = chosen.length && subjects.find(s => s.id === chosen[0].subjectId)
  const canPractice = items.some(item => item.available) || data.hasMore
  const filtered = !!options.subjectId || options.chip === 'repeat' || options.chip === 'recent'
  const sort = sorts.find(item => item.key === options.sort) || sorts[0]
  const filter = filters.find(item => item.key === options.chip) || filters[0]
  const judged = (summary.rightCount || 0) + (summary.wrongCount || 0)
  return {
    readingSize: state.readingSize || 'normal',
    items, subjective, subjects, eligible, filters, sorts, filtered, sortText: sort.text, sort: sort.key,
    pickHint: selectionSubject ? selectionSubject.name + '，可跨题库选择' : '点选同一科目的题目',
    canPractice,
    filterText: filter.text, bankFilter: options.questionBankId || '',
    scopeText: bank ? bank.name : subject ? subject.name : options.subjectId ? '已选范围' : '全部科目',
    scopePath: [subject && subject.name, bank && bank.name, !subjective && filter.key !== 'all' && filter.text].filter(Boolean).join(' / '),
    objectiveCount: summary.total || 0, subjectiveCount: summary.subjectiveCount || 0,
    repeatCount: summary.repeatCount || 0, recentCount: summary.recentCount || 0,
    accuracy: judged ? Math.round((summary.rightCount || 0) * 100 / judged) + '%' : '—',
    attempts: judged, correct: summary.rightCount || 0,
    picking: state.picking && !!items.length, pickedCount: chosen.length, pickedSubject: chosen[0] && chosen[0].subjectId || '',
    empty: emptyState(subjective, filtered, summary),
    footerText: !canPractice ? '暂无可练习的题目' : state.picking ? '重练所选' :
      eligible.length > 1 ? '选择科目重练' : subjective ? '开始复习' : '开始重练'
  }
}

module.exports = { wrongBookView, filters, sorts }
