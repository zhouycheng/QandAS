import { useEffect, useState } from 'react'
import { BookMarked, CircleCheck, Clock3, Layers, LoaderCircle, Plus } from 'lucide-react'
import { addPreset, defaultPreset, normalizePreset, samePreset, usePreferences, type Preset } from './account/preferences'
import { preview, remainingTrials, type PracticeOptions, type ScopePreview } from './practice'
import type { Bank, Scope } from './types'
import { Modal } from './Modal'
import { ConfigSelect } from './ConfigSelect'

export interface Setup { scope: Scope; mode?: Partial<PracticeOptions>; banks?: Bank[] }
const minutes = [0, 10, 20, 35, 45]
const durationLabel = (n: number) => n ? n + ' 分钟' : '不限时'
const timeChoices = [
  ...minutes.map(n => ({value: String(n), label: durationLabel(n)})),
  {value: 'custom', label: '自定义'},
]

function presetDetail(p: Preset) {
  const mode = p.mode === 'test' ? '模拟考试' : p.mode === 'view' ? '背题' : p.order === 'random' ? '随机' : '顺序'
  const count = p.count === 'ALL' ? '全部题目' : p.count ? '最多 ' + p.count + ' 题' : '未设题量'
  return [
    mode, ...(p.mode === 'practice' ? [p.feedback === 'IMMEDIATE' ? '即时反馈' : '交卷后反馈'] : []),
    count, durationLabel(p.duration),
  ].join(' · ')
}

function Tabs<T extends string>({name, entries, value, change}:{
  name:string;entries:Record<T,string>; value:T; change:(s:T)=>void
}) {
  return <div className="config-tabs" role="group" aria-label={name}>
    {(Object.keys(entries) as T[]).map(s => <button type="button" key={s} aria-pressed={value === s} onClick={() => change(s)}>{entries[s]}</button>)}
  </div>
}

export function Configure({ setup, loggedIn, onClose, onLogin, onStart, busy, error }: {
  setup: Setup; loggedIn:boolean; onClose:()=>void; onLogin:()=>void; onStart:(o:PracticeOptions)=>void; busy:boolean; error:string
}) {
  const {scope,banks,mode} = setup
  const preferences = usePreferences()
  const [preset, setPreset] = useState<Preset>(() => ({...defaultPreset(preferences),...mode}))
  const [selected, setSelected] = useState(scope.questionBankIds?.length ? scope.questionBankIds : [scope.questionBankId])
  const [message, setMessage] = useState('')
  const [estimate,setEstimate] = useState<ScopePreview>()
  const [failure,setFailure] = useState('')
  const [version, setVersion] = useState(0)
  const [customTime,setCustomTime] = useState(false)
  const normalized = normalizePreset(preset)
  const match = preferences.practicePresets.find(p => samePreset(p,normalized))
  const presetChoices = preferences.practicePresets.map(p => ({value:p.id, label:p.name, detail:presetDetail(p)}))
  if (!match) presetChoices.unshift({value:'', label:'自定义', detail:presetDetail(normalized)})
  const isCustomTime = customTime || !minutes.includes(preset.duration)
  const options: PracticeOptions = {
    ...scope, questionBankId:selected[0],questionBankIds:selected.length > 1 ? selected : undefined,
    mode:normalized.mode,order:normalized.order,count:normalized.count,feedback:normalized.feedback,duration:normalized.duration,
  }
  const valid = selected.length && (options.count === 'ALL' || (Number.isInteger(options.count) && Number(options.count) >= 1 && Number(options.count) <= 1000))
  const key = JSON.stringify(options)
  useEffect(() => {
    setFailure(''); setEstimate(undefined)
    if (!valid) return
    let live = true
    const id = window.setTimeout(() => {
      preview(JSON.parse(key)).then(r => { if (live) setEstimate(r) },e => { if (live) setFailure(e.message) })
    },120)
    return () => { live = false; clearTimeout(id) }
  }, [key,version,valid])
  const change = (p: Partial<Preset>) => { setPreset({...preset,...p}); setMessage('') }
  async function save() {
    try {
      const mode = normalized.mode === 'test' ? '模拟考试' : normalized.mode === 'view' ? '背题' : normalized.order === 'random' ? '随机练习' : '顺序练习'
      const count = normalized.count === 'ALL' ? '全部' : normalized.count + '题'
      const name = mode + ' ' + count + (normalized.duration ? ' ' + normalized.duration + '分钟' : '')
      const saved = await addPreset({...normalized,name})
      setMessage('已保存为「'+saved.name+'」')
    } catch(e) { setMessage((e as Error).message) }
  }
  const trials = loggedIn ? 0 : remainingTrials()
  const available = estimate?.availableCount ?? scope.count
  const requested = preset.count === 'ALL' ? 1000 : preset.count
  const visibleCount = Math.min(requested,available ?? requested)
  const canStart = valid && estimate?.selectedCount && !(options.count === 'ALL' && estimate.availableCount > 1000)
  return <Modal title="练习设置" onClose={busy ? undefined : onClose} width={525}>
    <form className="config" onSubmit={e => { e.preventDefault(); if (canStart && !busy) onStart(options) }}>
      <div className="config-title"><BookMarked size={18}/>{scope.title}</div>
      {!loggedIn && !trials ? <div className="quota"><p>本机两次试答已用完。登录后可以继续练习，并同步答题记录。</p>
        <button type="button" className="btn primary" onClick={onLogin}>登录后练习</button></div> : <>
      <fieldset disabled={busy}>
        {!!banks && banks.length > 1 && <div className="config-banks">
          {banks.map(b => <label key={b.id}><input type="checkbox" checked={selected.includes(b.id)}
            onChange={e => setSelected(e.target.checked ? [...selected,b.id] : selected.filter(id => id !== b.id))}/>{b.name}<small>{b.activeQuestionCount} 题</small></label>)}
        </div>}
        <div className="config-presets">
          <ConfigSelect label="练习预设" icon={Layers} value={match?.id ?? ''} choices={presetChoices} onChange={id => {
            const next = preferences.practicePresets.find(s => s.id === id)
            if (next) { change(next); setCustomTime(false) }
          }}/>
          <button className="config-save" type="button" disabled={!!match || !valid} onClick={save}>
            {match ? <><CircleCheck size={16}/>已保存</> : <><Plus size={15}/>保存为预设</>}
          </button>
        </div>
        {message && <small role="status">{message}</small>}
        <Tabs name="练习模式" entries={{practice:'练习',test:'模拟考试',view:'背题模式'}} value={preset.mode}
          change={mode => change({mode,...(mode === 'test' && !preset.duration && {duration:45})})} />
        {preset.mode === 'practice' ? <>
          <div className="config-line"><span>出题顺序</span><Tabs name="出题顺序" entries={{order:'顺序出题',random:'随机出题'}} value={preset.order} change={order => change({order})}/></div>
          <div className="config-line"><span>反馈时机</span><Tabs name="反馈时机" entries={{IMMEDIATE:'即时反馈',AFTER_FINISH:'交卷后反馈'}} value={preset.feedback} change={feedback => change({feedback})}/></div>
        </> : <p className="mode-note">{preset.mode === 'view' ? '按顺序展示题目、答案和解析，不计成绩。' : '随机出题，交卷后统一查看成绩和解析。'}</p>}
        <div className="config-line"><label htmlFor="question-count">练习题量</label>
          <div className="config-number"><input id="question-count" type="number" min={1} max={1000} required disabled={preset.count==='ALL'} value={visibleCount || ''}
            onChange={e => change({count:Math.min(Number(e.target.value), available || 1000)})}/>题
            <label><input type="checkbox" checked={preset.count==='ALL'} onChange={e => change({count:e.target.checked ? 'ALL' : Math.min(20,estimate?.availableCount || 20)})}/>全部</label>
          </div>
        </div>
        {preset.mode !== 'view' && <div className="config-line"><label htmlFor="duration">答题时间</label>
          <div className="config-number">
            {isCustomTime && <><input aria-label="自定义分钟" type="number" min={1} max={1440} required value={preset.duration || ''} onChange={e => change({duration:Number(e.target.value)})}/>分</>}
            <ConfigSelect id="duration" label="答题时间" icon={Clock3} choices={timeChoices}
              value={isCustomTime ? 'custom' : String(preset.duration)} onChange={value => {
                setCustomTime(value === 'custom')
                change({duration:value === 'custom' ? 60 : Number(value)})
              }}/>
          </div>
        </div>}
      </fieldset>
      <div className="estimate" role="status">
        {!valid ? '请选择题库和有效题量' : failure ? <button type="button" onClick={() => setVersion(v => v+1)}>{failure}，点击重试</button>
          : !estimate ? '正在核对题量…' : !canStart ? estimate.availableCount > 1000 ? '超过 1000 题，请缩小范围' : '当前范围暂无可用题目'
          : <><b>本次共 {estimate.selectedCount} 题</b>{options.count !== 'ALL' && estimate.selectedCount !== Math.min(estimate.availableCount,Number(options.count)) && <small>已按完整阅读题组调整</small>}</>}
        {!loggedIn && <span>游客试答剩余 {trials} 次</span>}
      </div>
      {error && <p className="warning" role="alert">{error}</p>}
      <button className="btn primary" type="submit" disabled={!canStart || busy}>{busy ? <><LoaderCircle className="spin"/>正在加载…</> :
        preset.mode === 'test' ? '开始考试' : preset.mode === 'view' ? '开始背题' : '开始练习'}</button>
      </>}
    </form>
  </Modal>
}
