const { wrongBookView, filters, sorts } = require('../models/wrong-book-presentation.js');
const { documentExcerpt } = require('../models/markdown-document.js');
const { preparePracticeRoute, routeQuery } = require('../repositories/practice-launch.js');
const practiceRepository = require('../repositories/practice-repository.js');
// 错题与收藏共用页面，列表、筛选及统计由服务端提供。
const TYPE_WRONG = 'wrong';
const TYPE_FAVORITE = 'favorite';
const PAGE_SIZE = 5;
const CHIPS = {
    wrong: [...filters, { key: 'subjective', text: '主观复习' }],
    favorite: [
        { key: 'all', text: '全部' },
        { key: 'pending', text: '待练习' },
        { key: 'practiced', text: '已练习' }
    ]
};
const SORT_OPTIONS = {
    wrong: sorts,
    favorite: [
        { key: 'recent', text: '最近保存' },
        { key: 'old', text: '最早收藏' }
    ]
};
const DIST_TONES = ['tone-0', 'tone-1', 'tone-2', 'tone-3'];
const EMPTY_TEXT = {
    wrong: '错题本是空的，练习中答错的题会自动进来',
    favorite: '还没有收藏，答题时点「收藏」即可加入'
};
function createNullStorage() {
    return {
        get() {
            return null;
        },
        set() { },
        remove() { },
        keys() {
            return [];
        }
    };
}
function formatMonthDay(timestamp, label) {
    const value = Number(timestamp) || 0;
    if (!value) {
        return '';
    }
    const date = new Date(value);
    return `${label} ${date.getMonth() + 1}月${date.getDate()}日`;
}
function getInitialWrongBookViewData() {
    return {
        // 页面身份：wrong = 错题本，favorite = 收藏本
        type: TYPE_WRONG,
        title: '错题本',
        statTitle: '错题统计',
        statHint: '',
        stats: [],
        // 科目分布（分段条 + 图例）
        dist: [],
        hasDist: false,
        // 筛选
        subjectFilters: [{ id: 'all', name: '全部科目' }],
        subjectFilter: 'all',
        subjectFilterText: '全部科目',
        subjectMenuOpen: false,
        sortText: '错次优先',
        // 状态筛选 chips
        chips: [],
        activeChip: 'all',
        // 列表
        items: [],
        collectionLoading: true,
        picking: false,
        filteredCount: 0,
        collectionError: '',
        loadingMore: false,
        loadMoreError: '',
        hasMore: false,
        totalCount: 0,
        pageCount: 1,
        page: 1,
        manage: false,
        // 底部
        footerText: '开始练习',
        footerHint: '',
        emptyText: EMPTY_TEXT.wrong
    };
}
class WrongBookViewModel {
    constructor(options) {
        const normalizedOptions = options || {};
        this.repository = normalizedOptions.repository || practiceRepository;
        this.storage = normalizedOptions.storage || createNullStorage();
        this.selected = new Set();
        this.tabFilters = {};
        this.state = {
            bankFilter: '', picking: false,
            type: TYPE_WRONG,
            subjectFilter: 'all',
            sort: 'urgent',
            activeChip: 'all',
            page: 1,
            manage: false,
            subjectMenuOpen: false
        };
    }
    readPreferences() {
        const preferences = this.repository.getPreferences && this.repository.getPreferences(this.storage);
        this.state.readingSize = preferences && preferences.fontSize || 'normal';
    }
    remoteOptions() {
        const filter = this.state.subjectFilter;
        return { kind: this.state.type === TYPE_FAVORITE ? 'FAVORITE' : 'WRONG', page: this.state.page,
            chip: this.state.activeChip, sort: this.state.activeChip === 'subjective' ? 'recent' : this.state.sort,
            questionBankId: this.state.bankFilter || undefined,
            subjectId: filter !== 'all' ? filter : undefined };
    }
    refreshRemote(options, append = false) {
        const scope = this.remoteOptions();
        this.requested = true;
        const pages = append ? [scope.page] : Array.from({ length: scope.page }, (_, index) => index + 1);
        return Promise.all(pages.map(page => this.repository.refreshRemote(this.storage, 'collection', { ...scope, ...options, page })))
            .then(() => this.refresh({})).catch(() => this.refresh({}));
    }
    loadMore() {
        if (this.morePromise) return this.morePromise;
        const view = this.buildViewData();
        if (!view.hasMore && !view.loadMoreError || view.collectionLoading) return null;
        if (!view.loadMoreError) this.state.page++;
        this.loadingMore = true;
        const pending = this.refreshRemote({}, true).then(() => {
            if (pending !== this.morePromise) return null;
            this.loadingMore = false;
            this.morePromise = null;
            return this.refresh({});
        });
        this.morePromise = pending;
        return pending;
    }
    resetRange(patch) {
        this.morePromise = null;
        this.loadingMore = false;
        this.requested = false;
        this.selected.clear();
        return this.refresh({ page: 1, picking: false, ...patch });
    }
    reload() {
        this.resetRange({});
        return this.refreshRemote({ force: true });
    }
    projectRemote() { return this.buildViewData(); }
    buildRemoteView() {
        const options = this.remoteOptions();
        const wrong = options.kind === 'WRONG';
        const resources = Array.from({ length: this.state.page }, (_, index) => this.repository.getRemoteCollection(this.storage, Object.assign({}, options, { page: index + 1 })));
        const summaryState = this.repository.getRemoteResourceState('collectionSummary', { kind: options.kind });
        const resource = resources[resources.length - 1];
        const first = resources[0];
        const page = first.data || resource.data || { items: [], total: 0 };
        const rows = Array.from(new Map(resources.flatMap(value => value.data && value.data.items || []).map(item => [item.questionId, item])).values());
        const summary = this.repository.getRemoteCollectionSummary(this.storage, options.kind) || { total: 0, facets: [] };
        const subjects = [{ id: 'all', name: '全部科目' }];
        const facets = summary.facets || [];
        const seenFilters = new Set();
        for (const facet of facets.concat(summary.subjectiveFacets || [])) {
            if (!seenFilters.has(facet.subjectId)) subjects.push({ id: facet.subjectId, name: facet.subjectName });
            seenFilters.add(facet.subjectId);
        }
        const types = { SINGLE_CHOICE: '单选题', MULTIPLE_CHOICE: '多选题', TRUE_FALSE: '判断题', FILL_BLANK: '填空题', SHORT_ANSWER: '简答题', MARKDOWN: 'Markdown 文档' };
        const items = rows.map(item => ({
            id: item.questionId, bankId: item.questionBankId, subjectId: item.subjectId,
            subjectName: item.subjectName, bankName: item.questionBankName, available: item.available,
            stem: item.type === 'MARKDOWN' ? documentExcerpt(item.stem) : item.stem,
            blankInputs: item.type === 'FILL_BLANK' ? [] : null, typeText: types[item.type],
            contentFormat: item.type === 'MARKDOWN' ? 'DOCUMENT' : item.contentFormat || 'PLAIN_TEXT',
            wrongCount: item.wrongCount || 0, practiced: !!item.practiced,
            dateText: formatMonthDay(Date.parse(item.lastPracticedAt || item.createdAt), item.lastPracticedAt ? '最近练习' : '收录于')
        }));
        const data = {
            type: this.state.type, title: wrong ? '错题本' : '收藏本',
            subjectFilters: subjects, subjectFilter: this.state.subjectFilter,
            activeChip: this.state.activeChip, items, filteredCount: page.total,
            totalCount: options.chip === 'subjective' ? summary.subjectiveCount || 0 : summary.total,
            pageCount: Math.max(1, Math.ceil(page.total / PAGE_SIZE)), page: this.state.page,
            manage: !wrong && this.state.manage,
            collectionLoading: !items.length && (first.status === 'loading' || first.status === 'idle' && !this.requested),
            collectionError: first.error || summaryState.error || '',
            loadingMore: !!this.loadingMore, loadMoreError: this.state.page > 1 ? resource.error || '' : '',
            hasMore: items.length < page.total
        };
        if (wrong) return Object.assign(data, wrongBookView(this.state, data, summary, options, this.selected));
        const distribution = new Map();
        for (const facet of facets) {
            const count = (distribution.get(facet.subjectId) || {}).count || 0;
            distribution.set(facet.subjectId, { subjectName: facet.subjectName, count: count + facet.count });
        }
        const counts = { all: summary.total, practiced: summary.practicedCount, pending: summary.pendingCount };
        return Object.assign(data, {
            statTitle: '收藏统计',
            statHint: `已完成 ${summary.total ? Math.round((summary.practicedCount || 0) / summary.total * 100) : 0}%`,
            stats: [
                { key: 'total', label: '收藏题', value: String(summary.total), unit: '道' },
                { key: 'practiced', label: '已练习', value: String(summary.practicedCount || 0), unit: '道' },
                { key: 'pending', label: '待练习', value: String(summary.pendingCount || 0), unit: '道' }
            ],
            dist: Array.from(distribution.values()).map((item, i) => ({ name: item.subjectName, count: item.count,
                percent: summary.total ? Math.round(item.count / summary.total * 100) : 0, tone: DIST_TONES[i % DIST_TONES.length] })),
            hasDist: facets.length > 0,
            subjectFilterText: this.getSubjectFilterText(subjects), subjectMenuOpen: this.state.subjectMenuOpen, sortText: this.getSortText(),
            chips: CHIPS.favorite.map(chip => ({ key: chip.key, text: `${chip.text} ${counts[chip.key] || 0}` })),
            items: items.map(item => ({
                ...item, title: `${item.subjectName} · ${item.bankName}`,
                badgeText: item.contentFormat === 'DOCUMENT' ? (item.practiced ? '已读' : '未读') : item.practiced ? '已练习' : '待练习',
                badgeTone: item.practiced ? 'done' : 'todo'
            })),
            footerText: `开始收藏练习 · ${page.total} 道`,
            footerHint: '做错的题会自动进入错题本', emptyText: this.getEmptyText(false, summary.total)
        });
    }
    static getInitialData() {
        return getInitialWrongBookViewData();
    }
    /** 只在首次进入时读参数；之后 onShow 走 refresh，避免把用户切到一半的筛选重置掉 */
    load(options) {
        const normalizedOptions = options || {};
        const rawType = normalizedOptions.type || normalizedOptions.tab;
        this.state.type = rawType === TYPE_FAVORITE ? TYPE_FAVORITE : TYPE_WRONG;
        this.tabFilters = {};
        this.state.subjectFilter = 'all';
        this.state.activeChip = 'all';
        this.state.page = 1;
        this.state.manage = false;
        this.state.subjectMenuOpen = false;
        this.state.sort = this.state.type === TYPE_WRONG ? 'urgent' : 'recent';
        return this.resetRange({ bankFilter: '' });
    }
    refresh(patch) {
        this.state = Object.assign({}, this.state, patch || {});
        const data = this.buildViewData();
        return { data };
    }
    buildViewData() {
        return this.buildRemoteView();
    }
    getSubjectFilterText(options) {
        const matched = options.find((option) => option.id === this.state.subjectFilter);
        return matched ? matched.name : '全部科目';
    }
    getSortText() {
        const list = SORT_OPTIONS[this.state.type] || SORT_OPTIONS.wrong;
        const matched = list.find((option) => option.key === this.state.sort);
        return matched ? matched.text : list[0].text;
    }
    getEmptyText(isWrong, total) {
        if (!total) {
            return isWrong ? EMPTY_TEXT.wrong : EMPTY_TEXT.favorite;
        }
        return '当前筛选下没有题目，换个条件试试';
    }
    // ---------- 交互 ----------
    setChip(key) {
        const keys = (CHIPS[this.state.type] || []).map((chip) => chip.key);
        if (keys.indexOf(key) === -1 || key === this.state.activeChip) {
            return null;
        }
        const { activeChip, subjectFilter, bankFilter } = this.state;
        if ((key === 'subjective') !== (activeChip === 'subjective')) {
            this.tabFilters[activeChip === 'subjective' ? 'subjective' : 'all'] = { activeChip, subjectFilter, bankFilter };
            return this.resetRange(this.tabFilters[key] || { activeChip: key, subjectFilter: 'all', bankFilter: '' });
        }
        return this.resetRange({ activeChip: key });
    }
    toggleSort() {
        const list = SORT_OPTIONS[this.state.type] || SORT_OPTIONS.wrong;
        const index = Math.max(list.findIndex((option) => option.key === this.state.sort), 0);
        const next = list[(index + 1) % list.length];
        return this.resetRange({ sort: next.key });
    }
    toggleSubjectMenu() {
        return this.refresh({ subjectMenuOpen: !this.state.subjectMenuOpen });
    }
    setSubject(subjectId, bankId) {
        return this.resetRange({ subjectFilter: subjectId || 'all', bankFilter: bankId || '', subjectMenuOpen: false });
    }
    clearFilters() {
        return this.resetRange({ subjectFilter: 'all', bankFilter: '', activeChip: this.state.activeChip === 'subjective' ? 'subjective' : 'all' });
    }
    togglePicking() {
        this.selected.clear();
        return this.refresh({ picking: !this.state.picking });
    }
    clearPicks() {
        this.selected.clear();
        return this.refresh({});
    }
    toggleQuestion(id) {
        if (!this.state.picking) return null;
        const view = this.buildViewData();
        const item = view.items.find(row => row.id === id);
        if (!item || !item.available) return null;
        if (view.pickedSubject && view.pickedSubject !== item.subjectId) return this.withToast('请选择同一科目的题目');
        if (this.selected.has(id)) this.selected.delete(id);
        else if (this.selected.size < 1000) this.selected.add(id);
        else return this.withToast('一次最多选 1000 题');
        return this.refresh({});
    }
    toggleManage() {
        if (this.state.type === TYPE_WRONG) return null;
        return this.refresh({ manage: !this.state.manage });
    }
    // ---------- 写操作 ----------
    removeItem(questionId) {
        if (!questionId) {
            return null;
        }
        if (this.state.type === TYPE_WRONG) return null;
        return this.repository.removeQuestionFavorites(this.storage, [questionId]).then(() => this.refreshRemote({ force: true })).then(() => {
            if (this.state.page > this.buildViewData().pageCount) {
                this.state.page = this.buildViewData().pageCount;
                return this.refreshRemote();
            }
            return this.withToast('已取消收藏');
        });
    }
    clearFavorites() {
        if (this.state.type === TYPE_WRONG) return null;
        return this.repository.clearFavorites(this.storage).then(() => { this.state.page = 1; return this.refreshRemote({ force: true }); }).then(() => this.withToast('已清空收藏'));
    }
    withToast(title) {
        const result = this.refresh({});
        result.command = { type: 'toast', title };
        return result;
    }
    // 同科目可跨题库。自由选题只提交勾选的 ID，整组练习由服务端在完整筛选范围取题。
    createPracticeCommand({ id, subjectId } = {}) {
        const options = this.remoteOptions();
        const view = this.buildViewData();
        const toast = title => ({ command: { type: 'toast', title } });
        let target, ids;
        if (options.kind === 'FAVORITE') {
            const summary = this.repository.getRemoteCollectionSummary(this.storage, options.kind);
            const facets = (summary && summary.facets || []).filter(item => !options.subjectId || item.subjectId === options.subjectId);
            if (facets.length > 1 && view.filteredCount) return toast('请先筛选同一题库的题目进行练习');
            if (facets.length === 1) target = { id: facets[0].subjectId, bankIds: [facets[0].questionBankId] };
        } else if (id || view.picking) {
            const items = view.items.filter(item => item.available && (id ? item.id === id : item.selected));
            if (!items.length) return toast(id ? '这道题暂不可练习' : '请先选择题目');
            if (items.some(item => item.subjectId !== items[0].subjectId)) return toast('请选择同一科目的题目');
            ids = items.map(item => item.id);
            target = { id: items[0].subjectId, bankIds: [...new Set(items.map(item => item.bankId))] };
        } else {
            if (!subjectId && view.eligible.length > 1) return { command: { type: 'pickSubject' } };
            target = subjectId ? view.eligible.find(item => item.id === subjectId) : view.eligible[0];
        }
        if (!target || !target.bankIds[0] || !view.filteredCount) return toast('当前没有可练习的题目');
        if (target.bankIds.length > 100) return toast('题库较多，请先筛选题库');
        const scope = { questionBankId: target.bankIds[0], selectionKind: options.kind, collectionChip: options.chip };
        if (target.bankIds.length > 1) scope.questionBankIds = target.bankIds;
        if (ids) scope.questionIds = ids;
        return preparePracticeRoute(this.storage, this.repository, scope, ids ? { count: ids.length } : undefined).then(({ route }) => {
            if (scope.questionBankIds) route.bankIds = target.bankIds.join(',');
            if (ids && !route.selectionKey) route.ids = ids.join(',');
            Object.assign(route, { subjectId: target.id, selectionKind: options.kind, collectionChip: options.chip });
            return { command: { type: 'navigate', url: '/page/practice/index?' + routeQuery(route) } };
        });
    }
}
module.exports = {
    PAGE_SIZE,
    TYPE_FAVORITE,
    TYPE_WRONG,
    WrongBookViewModel,
};
