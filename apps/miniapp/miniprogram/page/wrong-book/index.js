const navigation = require('../../utils/navigation.js')
const { withPageLifecycle } = require('../../utils/page-lifecycle.js')
const { WrongBookViewModel } = require('../../viewmodels/wrong-book-viewmodel.js')
const { createWxStorageAdapter } = require('../../utils/wx-storage.js')
const sheetTitles = { stats: '全部科目统计', scope: '选择科目或题库', sort: '排序方式', filter: '筛选客观错题', practice: '选择重练科目' }

function startPractice(page, target = {}) {
  if (page.launch) return
  const result = page.viewModel.createPracticeCommand(target)
  if (!result || !result.then) return page.applyViewModelResult(result)
  const launch = page.launch = {}
  page.setData({ starting: target.id || 'group', sheet: '' })
  return result.then(value => {
    if (page.launch !== launch) return
    page.applyViewModelResult(value)
  }).catch(error => {
    if (page.launch === launch) wx.showToast({ title: error.message || '暂时无法开始练习', icon: 'none' })
  }).finally(() => {
    if (page.launch !== launch) return
    page.launch = null
    page.setData({ starting: '' })
  })
}

Page(withPageLifecycle({
  data: { ...WrongBookViewModel.getInitialData(), sheet: '', panel: '', sheetTitle: '', starting: '' },

  onLoad(options) {
    this.viewModel = new WrongBookViewModel({
      storage: createWxStorageAdapter()
    })
    this.applyViewModelResult(this.viewModel.load(options))
  },

  // 从题目详情返回时重新读一遍：可能刚取消过收藏
  onShow() {
    if (!this.viewModel) {
      return
    }

    this.viewModel.readPreferences()
    this.applyViewModelResult(this.viewModel.refresh({}))
    this.applyViewModelResult(this.viewModel.refreshRemote())
  },

  onHide() {
    this.launch = null
    if (this.data.starting) this.setData({ starting: '' })
  },

  onUnload() { this.launch = null },

  getRefreshError() { return this.data.collectionError },

  onPullDownRefresh() {
    if (!this.viewModel) {
      wx.stopPullDownRefresh()
      return
    }

    if (this.launch || this.data.sheet) return
    return this.applyViewModelResult(this.viewModel.reload())
  },

  applyCollectionChange(result) {
    if (!result) return
    this.applyViewModelResult(result)
    if (this.data.type === 'wrong') wx.pageScrollTo({ scrollTop: 0, duration: 0 })
    return this.applyViewModelResult(this.viewModel.refreshRemote())
  },

  handleRetryLoad() { return this.applyViewModelResult(this.viewModel.refreshRemote({ force: true })) },

  handleManageTap() {
    this.applyViewModelResult(this.viewModel.toggleManage())
  },

  handleSubjectMenuTap() {
    this.applyViewModelResult(this.viewModel.toggleSubjectMenu())
  },

  handleSubjectPick(e) {
    if (this.launch) return
    const { id, bank } = e.currentTarget.dataset
    if (this.data.type === 'wrong') {
      this.handleCloseSheet()
      if (id === this.data.subjectFilter && (bank || '') === this.data.bankFilter) return
    }
    return this.applyCollectionChange(this.viewModel.setSubject(id, bank))
  },

  handleSheetTap(e) {
    if (this.launch) return
    const sheet = e.currentTarget.dataset.sheet
    this.setData({ sheet, panel: sheet, sheetTitle: sheetTitles[sheet] })
  },

  handleCloseSheet() { this.setData({ sheet: '' }) },

  handleTabTap(e) {
    const key = e.currentTarget.dataset.key
    if (this.launch || this.data.subjective === (key === 'subjective')) return
    return this.applyCollectionChange(this.viewModel.setChip(key))
  },

  handleFilterPick(e) {
    const { key } = e.currentTarget.dataset
    if (!this.data.sheet || this.launch) return
    const sort = this.data.sheet === 'sort'
    this.handleCloseSheet()
    if (sort && this.data.sort === key) return
    return this.applyCollectionChange(sort ? this.viewModel.toggleSort() : this.viewModel.setChip(key))
  },

  handleReset() {
    if (!this.launch) return this.applyCollectionChange(this.viewModel.clearFilters())
  },

  handleEmptyAction() {
    if (this.data.collectionError) return this.handleRetryLoad()
    const target = this.data.empty.target
    if (target === 'reset') return this.handleReset()
    if (target === 'catalog') return navigation.switchTab({ url: '/page/bank-detail/index' })
    return this.applyCollectionChange(this.viewModel.setChip(target))
  },

  handlePickMode() {
    if (!this.launch) this.applyViewModelResult(this.viewModel.togglePicking())
  },

  handleClearPicks() {
    if (!this.launch) this.applyViewModelResult(this.viewModel.clearPicks())
  },

  handleRedo(e) { return startPractice(this, { id: e.currentTarget.dataset.id }) },

  handleStartSubject(e) {
    if (this.data.sheet === 'practice') return startPractice(this, { subjectId: e.currentTarget.dataset.id })
  },

  // 收藏本保留原来的点击切换排序。
  handleSortTap() {
    this.applyCollectionChange(this.viewModel.toggleSort())
  },

  handleChipTap(e) {
    this.applyCollectionChange(this.viewModel.setChip(e.currentTarget.dataset.key))
  },

  onReachBottom() { if (!this.data.loadMoreError) return this.handleLoadMore() },

  handleLoadMore() {
    const pending = this.viewModel.loadMore()
    if (!pending) return
    this.applyViewModelResult(this.viewModel.refresh({}))
    return this.applyViewModelResult(pending)
  },

  handleItemTap(e) {
    const questionId = e.currentTarget.dataset.id

    if (!questionId || this.launch) return
    if (this.data.type === 'wrong') {
      const row = (this.data.items || []).find(item => item.id === questionId)
      if (row && !row.available) return wx.showToast({ title: '这道题暂不可用', icon: 'none' })
      if (this.data.picking) return this.applyViewModelResult(this.viewModel.toggleQuestion(questionId))
    }

    navigation.navigateTo({
      url: `/page/question-detail/index?id=${encodeURIComponent(questionId)}${this.data.type === 'wrong' ? '&latest=1' : ''}`
    })
  },

  handleRemoveTap(e) {
    if (this.data.type !== 'favorite') return
    const questionId = e.currentTarget.dataset.id

    wx.showModal({
      title: '取消收藏',
      content: '确定取消收藏这道题吗？',
      success: (res) => {
        if (res.confirm) {
          this.applyViewModelResult(this.viewModel.removeItem(questionId))
        }
      }
    })
  },

  // 管理态下主按钮是「清空」，非管理态是「开始练习」
  handleFooterTap() {
    if (this.data.type !== 'favorite' || !this.data.manage) return startPractice(this)

    wx.showModal({
      title: '清空收藏',
      content: `将清空全部 ${this.data.totalCount} 道收藏，确定继续吗？`,
      success: (res) => {
        if (res.confirm) {
          this.applyViewModelResult(this.viewModel.clearFavorites())
        }
      }
    })
  },

  applyViewModelResult(result) {
    if (result && typeof result.then === 'function') {
      return result.then((value) => this.applyViewModelResult(value)).catch((error) => wx.showToast({ title: error.message || '请求失败', icon: 'none' }))
    }
    if (!result) {
      return
    }

    if (result.data) {
      this.setData(result.data)
    }

    this.applyViewModelEffects(result)
  },

  applyViewModelEffects(result) {
    if (!result.command) {
      return
    }

    if (result.command.type === 'pickSubject') {
      this.setData({ sheet: 'practice', panel: 'practice', sheetTitle: sheetTitles.practice })
      return
    }

    if (result.command.type === 'toast') {
      wx.showToast({
        title: result.command.title || '操作完成',
        icon: 'none'
      })
      return
    }

    if (result.command.type === 'navigate' && result.command.url) {
      navigation.navigateTo({ url: result.command.url, success: () => {
        if (this.data.picking) this.applyViewModelResult(this.viewModel.togglePicking())
      } })
    }
  }
}))
