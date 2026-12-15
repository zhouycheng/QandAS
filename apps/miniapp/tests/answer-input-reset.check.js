const assert = require('node:assert/strict')
const fs = require('node:fs')
const { PracticeSession } = require('../miniprogram/models/practice-session.js')
const { mapQuestion } = require('../miniprogram/repositories/online-practice.js')
const { PracticeViewModel } = require('../miniprogram/viewmodels/practice-viewmodel.js')

function shortAnswer(id) {
  return mapQuestion({ itemId: id, question: { id, type: 'SHORT_ANSWER', stem: '题干 ' + id, options: [] } }, { referenceAnswer: '参考答案' })
}

let definition
const priorPage = global.Page, priorWx = global.wx
global.Page = value => { definition = value }
global.wx = { getWindowInfo: () => ({ windowWidth: 375, windowHeight: 667 }) }
require('../miniprogram/page/practice/index.js')
const page = () => Object.assign({}, definition, {
  data: JSON.parse(JSON.stringify(definition.data)),
  setData(patch, done) { Object.assign(this.data, patch); if (done) done() },
  pageVisible: true,
  scheduleMeasure() {}, observeSaveStatus() {}, applyViewModelEffects() {}, clearAutoAdvance() {}
})

try {
  // 输入框以 answerInputVersion 为键：版本变化时原生节点重建，而不是依赖同值回写
  const template = fs.readFileSync(require.resolve('../miniprogram/templates/practice-response.wxml'), 'utf8')
  assert.match(template, /wx:for="\{\{\[answerInputVersion\]\}\}" wx:key="\*this"/, '简答题输入框按重建版本渲染')

  const session = new PracticeSession({ quiz: { bankId: 'bank', questions: [shortAnswer('q0'), shortAnswer('q1'), shortAnswer('q2')] }, mode: 'practice', feedback: 'AFTER_FINISH' })
  const subject = page()
  subject.viewModel = { session, setAnswerText: value => session.setAnswerText(value), goNext: () => session.goNext() }
  subject.applyViewModelResult(session.reset())

  subject.onAnswerFocus({ detail: {} })
  subject.inputAnswerText({ detail: { value: '随便写写' } })
  assert.equal(subject.data.answerText, '', '输入过程不回写页面数据，原生输入框内容领先于 data')

  const typed = subject.data.answerInputVersion
  subject.applyViewModelResult({ data: { timerSeconds: 42, timerText: '00:42' } })
  assert.equal(subject.data.answerInputVersion, typed, '计时等刷新不重建输入框')

  subject.onAnswerBlur()
  subject.applyViewModelResult(session.goNext())
  assert.equal(subject.data.currentIndex, 1)
  assert.equal(subject.data.answerText, '', '下一题没有草稿时应清空')
  assert.equal(subject.data.answerInputVersion, typed + 1, '切题时递增版本以重建输入框')
  assert.equal(subject.answerFocused, false, '切题后不再视为聚焦')

  subject.applyViewModelResult(session.goPrev())
  assert.equal(subject.data.answerText, '随便写写', '回到原题恢复草稿')
  assert.equal(subject.data.answerInputVersion, typed + 2)

  const beforeJump = subject.data.answerInputVersion
  subject.onAnswerFocus({ detail: {} })
  subject.applyViewModelResult({ data: { answerText: '旧值', blankInputs: [], timerText: '00:41' } })
  assert.equal(subject.data.answerText, '随便写写', '同一题聚焦期间保持原生输入')
  assert.equal(subject.data.answerInputVersion, beforeJump, '同一题不重建输入框')

  // 真实 ViewModel 链路：每次输入都落盘，草稿按题目各自保存，切回时恢复
  const stored = []
  const writer = page()
  writer.viewModel = new PracticeViewModel({ storage: { get: () => null, set: (key, value) => { stored.push([key, value]) } } })
  const saves = []
  writer.viewModel.persistSession = force => { saves.push(force); writer.viewModel.session.getPersistedState() }
  writer.viewModel.online = { get: () => null, put() {}, save() {}, flush: () => Promise.resolve() }
  writer.viewModel.trial = false
  writer.viewModel.readOnlyReview = false
  writer.viewModel.session = session
  writer.applyViewModelResult(session.reset())
  saves.length = 0
  writer.inputAnswerText({ detail: { value: '第一题草稿' } })
  assert.equal(saves.length, 1, '每次输入都会触发落盘')
  assert.equal(session.state.answers[0].text, '第一题草稿')
  writer.navigateNext(false, false)
  assert.equal(writer.data.currentIndex, 1)
  assert.equal(writer.data.answerText, '', '新题输入框为空，不显示上一题草稿')
  writer.inputAnswerText({ detail: { value: '第二题草稿' } })
  writer.goPrev()
  assert.equal(writer.data.answerText, '第一题草稿', '切回第一题恢复自己的草稿')
  assert.equal(session.state.answers[1].text, '第二题草稿', '离开第二题后草稿仍保留')
  writer.navigateNext(false, false)
  assert.equal(writer.data.answerText, '第二题草稿', '再到第二题恢复自己的草稿')
  assert.ok(saves.length >= 4, '切题前后各保存一次')
} finally { global.Page = priorPage; global.wx = priorWx }
