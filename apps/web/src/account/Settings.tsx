import { useState, type FormEvent } from 'react'
import { ArrowLeft, Check, ChevronRight, PencilLine, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { getAuth } from '../api'
import {
  defaultPreset, fontPx, getPreferences, initialPreset, normalizePreset, refreshPreferences,
  resolveConflict, samePreset, savePreferences, usePreferenceState, type Preferences, type Preset,
} from './preferences'

const fontLabels = { small: '小', normal: '标准', large: '大', xlarge: '特大', xxlarge: '超大' }
const modes = { practice: '练习', test: '模拟考', view: '背题' }

function summary(p: Preset) {
  return [
    modes[p.mode],
    ...(p.mode === 'practice' ? [p.feedback === 'IMMEDIATE' ? '即时反馈' : '交卷后反馈', p.order === 'order' ? '顺序' : '随机'] : []),
    p.count === 'ALL' ? '全部题目' : p.count + ' 题',
    p.duration ? p.duration + ' 分钟' : '不限时',
  ].join(' · ')
}

function Choices<T extends string>({ label, labels, value, onSelect }:
    { label: string; labels: Record<T, string>; value: T; onSelect: (value: T) => void }) {
  return <div className="ac-choices" role="group" aria-label={label}>
    {(Object.keys(labels) as T[]).map(key =>
      <button key={key} type="button" aria-pressed={value === key} onClick={() => onSelect(key)}>{labels[key]}</button>)}
  </div>
}

function PresetEditor({ preset, onBack }: { preset: Preset; onBack: () => void }) {
  const [draft, setDraft] = useState(preset)
  const [count, setCount] = useState(String(preset.count === 'ALL' ? 20 : preset.count))
  const [duration, setDuration] = useState(String(preset.duration))
  const [error, setError] = useState('')
  const [remove, setRemove] = useState(false)
  const isNew = !preset.id
  const isDefault = getPreferences().defaultPracticePresetId === preset.id
  const update = (value: Partial<Preset>) => { setDraft({ ...draft, ...value }); setError('') }

  function currentPresets() {
    const list = getPreferences().practicePresets
    const existing = list.find(p => p.id === preset.id)
    if (!isNew && (!existing || existing.name !== preset.name || !samePreset(existing, preset))) {
      throw new Error('该预设已有更新，请返回列表后重新编辑')
    }
    return list
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (remove) return
    const next = normalizePreset({
      ...draft, id: preset.id || crypto.randomUUID(),
      count: draft.count === 'ALL' ? 'ALL' : Number(count), duration: Number(duration),
    })
    try {
      const list = currentPresets()
      await savePreferences({ practicePresets: isNew ? [...list, next] :
        list.map(p => p.id === preset.id ? next : p) })
      onBack()
    } catch (e) { setError((e as Error).message) }
  }

  async function deletePreset() {
    try {
      await savePreferences({ practicePresets: currentPresets().filter(p => p.id !== preset.id) })
      onBack()
    } catch (e) { setError((e as Error).message) }
  }

  return <form className="ac-editor" onSubmit={save}>
    <button type="button" onClick={onBack} className="ac-back"><ArrowLeft size={16} /> 返回预设列表</button>
    <label className="ac-label" htmlFor="ac-name">预设名称</label>
    <input id="ac-name" className="ac-input" required maxLength={30} autoFocus
      value={draft.name} onChange={e => update({ name: e.target.value })} placeholder="例如：考前冲刺" />
    <span className="ac-label">答题模式</span>
    <Choices label="答题模式" labels={modes} value={draft.mode} onSelect={mode => update({ mode })} />
    {draft.mode === 'practice' ? <>
      <div className="ac-pair">
        <span>反馈时机</span>
        <Choices label="反馈时机" labels={{ IMMEDIATE: '即时', AFTER_FINISH: '交卷后' }}
          value={draft.feedback} onSelect={feedback => update({ feedback })} />
      </div>
      <div className="ac-pair">
        <span>出题顺序</span>
        <Choices label="出题顺序" labels={{ order: '顺序', random: '随机' }}
          value={draft.order} onSelect={order => update({ order })} />
      </div>
    </> : <p className="ac-subtle">{draft.mode === 'test' ? '随机出题，交卷后统一揭晓答案。' : '顺序展示题目、参考答案及解析，不限时。'}</p>}
    <div className="ac-pair">
      <label htmlFor="ac-count">练习题量</label>
      <div className="ac-unit">
        <input aria-label="题量" id="ac-count" className="ac-input" type="number" required min={1} max={1000} step={1}
          disabled={draft.count === 'ALL'} value={draft.count === 'ALL' ? '' : count} onChange={e => setCount(e.target.value)} /><span>题</span>
        <label><input type="checkbox" checked={draft.count === 'ALL'} onChange={e => update({ count: e.target.checked ? 'ALL' : Number(count) })} />全部</label>
      </div>
    </div>
    {draft.mode !== 'view' && <div className="ac-pair">
      <label htmlFor="ac-duration">答题时间</label>
      <div className="ac-unit">
        <input id="ac-duration" className="ac-input" type="number" required min={0} max={1440} step={1} value={duration}
          onChange={e => setDuration(e.target.value)} /><span>分钟</span><small>0 表示不限时</small>
      </div>
    </div>}
    {error && <p className="ac-message ac-error" role="alert">{error}</p>}
    {remove ? <div className="ac-actions">
      <span>确定删除此预设？</span>
      <button className="btn" type="button" onClick={() => setRemove(false)}>取消</button>
      <button type="button" className="btn ac-danger" onClick={deletePreset}>确认删除</button>
    </div> : <div className="ac-actions">
      {!isNew && !isDefault && <button type="button" className="ac-danger" onClick={() => setRemove(true)}><Trash2 size={16} />删除</button>}
      {isDefault && <span className="ac-subtle">当前默认预设</span>}
      <button type="submit" className="btn primary">{isNew ? '添加预设' : '保存修改'}</button>
    </div>}
  </form>
}

export default function Settings() {
  const [page, setPage] = useState<'reading' | 'presets'>('reading')
  const [edit, setEdit] = useState<Preset | null>(null)
  const [error, setError] = useState('')
  const state = usePreferenceState()
  const prefs = state.preferences
  const active = defaultPreset(prefs)
  const account = !!getAuth()

  const attempt = (operation: Promise<unknown>) => {
    setError('')
    operation.catch(e => setError(e.message))
  }
  const save = (patch: Partial<Preferences>) => attempt(savePreferences(patch))

  return <div className="ac-settings">
    {!edit && <Choices label="答题偏好分类" labels={{ reading: '阅读与答题', presets: '练习预设' }} value={page}
      onSelect={value => { setPage(value); setError('') }} />}
    {edit ? <PresetEditor key={edit.id} preset={edit} onBack={() => setEdit(null)} /> :
      page === 'reading' ? <>
        <button className="ac-default" type="button" onClick={() => setPage('presets')}>
          <span>默认练习预设</span><strong>{active.name}</strong><ChevronRight size={16} />
        </button>
        <div className="ac-font">
          <p>题目字号</p>
          <div className="ac-preview" style={{ fontSize: fontPx[prefs.fontSize] }}>以下哪一项是正确的？</div>
          <Choices label="题目字号" labels={fontLabels} value={prefs.fontSize} onSelect={fontSize => save({ fontSize })} />
        </div>
        {([
          ['autoNextWhenCorrect', '答对后自动下一题', '即时反馈时，答对 0.8 秒后自动翻题。'],
          ['optionOutline', '显示选项边框', '关闭后隐藏选项底色和边框，缩小选项间距。'],
        ] as const).map(([key, title, detail]) => <button type="button" key={key} className="ac-toggle"
          role="switch" aria-checked={prefs[key]} aria-label={title} onClick={() => save({ [key]: !prefs[key] })}>
          <span>{title}<small>{detail}</small></span><span className="ac-switch" aria-hidden="true" />
        </button>)}
        <button className="ac-reset" type="button" onClick={() => save({ fontSize: 'normal', optionOutline: false, autoNextWhenCorrect: false })}>
          <RotateCcw size={14} />恢复默认阅读与答题设置
        </button>
      </> : <>
        <p className="ac-subtle ac-note">选择一个默认预设，开始练习时可临时调整。</p>
        <div className="ac-list">{prefs.practicePresets.map(p => <div key={p.id} data-selected={active.id === p.id} className="ac-preset">
          <button className="ac-select" type="button" aria-pressed={active.id === p.id} onClick={() => {
            if (active.id !== p.id) save({ defaultPracticePresetId: p.id })
          }}>
            <span className="ac-radio">{active.id === p.id && <Check size={13} strokeWidth={3} />}</span>
            <span><strong>{p.name}</strong><small>{summary(p)}</small></span>
          </button>
          <button type="button" className="icon-btn" aria-label={'编辑预设 ' + p.name} title="编辑预设" onClick={() => setEdit(p)}>
            <PencilLine size={16} />
          </button>
        </div>)}</div>
        <button type="button" className="btn ac-add" disabled={prefs.practicePresets.length >= 100}
          onClick={() => setEdit({ ...initialPreset, name: '', id: '' })}>
          <Plus size={16} />新建预设
        </button>
      </>}
    {error && <p role="alert" className="ac-message ac-error">{error}</p>}
    {state.conflict ? <div role="alert" className="ac-sync">
      其他设备已修改答题设置，请选择要保留的版本。
      <div><button type="button" className="btn" onClick={() => attempt(resolveConflict(false))}>使用云端</button>
        <button type="button" className="btn primary" onClick={() => attempt(resolveConflict(true))}>保留本机</button></div>
    </div> : state.error ? <div role="alert" className="ac-sync">
      {state.pending ? '设置已保存在本机，暂未同步。' : '暂时无法读取云端设置。'}{state.error}
      <button className="ac-back" type="button" onClick={() => attempt(refreshPreferences())}>重试</button>
    </div> : !edit && <p className="ac-status" role="status">{!account ? '游客设置仅保存在本机' : state.pending ? '正在同步设置…' : '设置随账号同步'}</p>}
  </div>
}
