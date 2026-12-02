import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import {
  Armchair, ChevronRight, Compass, MapPin, PanelsTopLeft,
  Ruler, ShieldCheck, SlidersHorizontal, Wallet, X,
} from 'lucide-react'
import { PRESETS, type Room } from './model'

export type MiniTab = 'home' | 'space' | 'furniture' | 'risks' | 'rent'
const tabs = [
  { id: 'home', label: '漫游', icon: Compass },
  { id: 'space', label: '空间', icon: PanelsTopLeft },
  { id: 'furniture', label: '家具', icon: Armchair },
  { id: 'risks', label: '避坑', icon: ShieldCheck },
  { id: 'rent', label: '租金', icon: Wallet },
] as const
const actions = [
  { id: 'space', label: '调空间', icon: SlidersHorizontal, detail: '尺寸与设施' },
  { id: 'furniture', label: '加家具', icon: Armchair, detail: '摆放与选配' },
  { id: 'risks', label: '看避坑', icon: ShieldCheck, detail: '布局体检' },
  { id: 'rent', label: '算租金', icon: Wallet, detail: '片区与预算' },
] as const
const titles = { space: '空间配置', furniture: '家具库', risks: '避坑体检报告', rent: '租金与看房' }
const presetPills: Record<string, string> = {
  area10: '10㎡ 单间', area20: '20㎡ 独卫', area30: '30㎡ 阳台', loft35: '35㎡ 复式', custom: '自定义',
}
type Props = {
  room: Room; tab: MiniTab; onTab: (tab: MiniTab) => void; onPreset: (id: string) => void
  area: number; score: number; districtName: string; shortDistrict: string; rent: number
  features: ReactNode; hubName: string; commute: number
  cloudActions?: ReactNode; sharedBanner?: ReactNode
  onWide: () => void; cameraRevision: number; capsule: ReactNode; canvas: ReactNode; panel: ReactNode; notice: ReactNode
}
export function MiniShell({ room, tab, onTab, onPreset, area, score, districtName, shortDistrict, rent,
  features, hubName, commute, cloudActions, sharedBanner, onWide, cameraRevision, capsule, canvas, panel, notice }: Props) {
  const open = tab !== 'home'
  const activeIndex = Math.max(0, tabs.findIndex(t => t.id === tab))
  const scroll = useRef<HTMLElement>(null)
  const sheetTitle = useRef<HTMLHeadingElement>(null)
  const presets = useRef<HTMLDivElement>(null)
  const homeButton = useRef<HTMLButtonElement>(null)
  const priorTab = useRef(tab)

  // iOS 1:1 pull-to-dismiss sheet gesture state
  const [dragY, setDragY] = useState(0)
  const [draggingSheet, setDraggingSheet] = useState(false)
  const pullRef = useRef<{ id: number; startY: number; startTime: number } | null>(null)

  useEffect(() => { setDragY(0); setDraggingSheet(false); pullRef.current = null }, [tab])
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }) }, [cameraRevision])
  useEffect(() => {
    if (tab !== 'home') sheetTitle.current?.focus({ preventScroll: true })
    else if (priorTab.current !== 'home') {
      scroll.current?.scrollTo({ top: 0 })
      homeButton.current?.focus({ preventScroll: true })
    }
    priorTab.current = tab
  }, [tab])
  useEffect(() => {
    presets.current?.querySelector('button[aria-pressed="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [room.presetId])

  const startPull = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    pullRef.current = { id: e.pointerId, startY: e.clientY, startTime: performance.now() }
    setDraggingSheet(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const movePull = (e: PointerEvent<HTMLDivElement>) => {
    const pull = pullRef.current
    if (!pull || pull.id !== e.pointerId) return
    const dy = e.clientY - pull.startY
    // Rubber-band upward drag; 1:1 downward pull tracking
    setDragY(dy < 0 ? dy * 0.2 : dy)
  }
  const endPull = (e: PointerEvent<HTMLDivElement>) => {
    const pull = pullRef.current
    if (!pull || pull.id !== e.pointerId) return
    pullRef.current = null
    setDraggingSheet(false)
    const dy = e.clientY - pull.startY
    const dt = Math.max(1, performance.now() - pull.startTime)
    const velocity = dy / dt
    if (dy > 88 || (dy > 36 && velocity > 0.45)) {
      setDragY(0)
      onTab('home')
    } else {
      setDragY(0)
    }
  }

  const dismissProgress = open ? Math.min(1, Math.max(0, dragY / 260)) : 1
  const recededScale = open ? 0.955 + 0.045 * dismissProgress : 1

  return <div className="mini-stage">
    <div className="mini-frame" data-shell-mode="miniapp">
      <header className="mini-header">
        <div className="mini-header-left">
          <button className={'mini-location' + (shortDistrict.length > 2 ? ' long-name' : '')}
            aria-label={'上海 · ' + shortDistrict + '租金参考'} onClick={() => onTab('rent')} title={'上海 · ' + districtName}>
            <MapPin aria-hidden="true" size={12}/><span><span className="mini-city">上海 · </span>{shortDistrict}</span>
          </button>
          <button className="mini-wide" onClick={onWide} title="切换到宽屏工作台">宽屏</button>
        </div>
        <h1><span>RoomFit</span> 住好房</h1>
        {capsule}
      </header>
      <div className="mini-body">
        <main
          className={'mini-scroll' + (open ? ' is-receded' : '') + (draggingSheet ? ' is-dragging' : '')}
          style={open ? { transform: `scale(${recededScale.toFixed(4)})` } : undefined}
          ref={scroll}
          inert={open}
          aria-hidden={open || undefined}
        >
          {sharedBanner}
          <div className="mini-presets" aria-label="房间预设" ref={presets}>
            {PRESETS.map(p => <button key={p.id} aria-pressed={room.presetId === p.id}
              onClick={() => onPreset(p.id)}>{presetPills[p.id]}</button>)}
          </div>
          {features}
          {canvas}
          <div className="mini-home-info">
            <section className="mini-summary" aria-label="当前房型实时摘要">
              <div className="mini-room-line"><h2>{room.name}</h2>
                <button className="mini-score" onClick={() => onTab('risks')} aria-label={'查看布局评分 ' + score + ' 分'}>
                  <strong>{score}</strong> 分
                </button>
              </div>
              <div className="mini-area"><Ruler size={14} aria-hidden="true"/>净起居 <b>{area.toFixed(2)}㎡</b>
                <span className="mini-separator">·</span>{room.items.length} 件家具</div>
              <button className="mini-rent-link" onClick={() => onTab('rent')} aria-label="工作选址与周边匹配" title={'通勤至' + hubName}>
                <MapPin size={14} aria-hidden="true"/><span>{districtName} 参考</span>
                <strong>¥{rent.toLocaleString('zh-CN')}</strong><span>/月 · 通勤约 {commute} 分</span><ChevronRight size={13}/>
              </button>
              {cloudActions}
            </section>
            <div className="mini-quick-grid" aria-label="快捷操作">
              {actions.map(({ id, label, detail, icon: Icon }) => <button key={id} className={'mini-action mini-action-' + id}
                aria-label={label} onClick={() => onTab(id)}>
                <i><Icon size={19} strokeWidth={1.65}/></i><span><strong>{label}</strong><small>{detail}</small></span><ChevronRight size={13}/>
              </button>)}
            </div>
          </div>
        </main>
        {open && <>
          <div
            className={'mini-scrim' + (draggingSheet ? ' is-dragging' : '')}
            style={{ opacity: Number((1 - dismissProgress * 0.85).toFixed(3)) }}
            aria-hidden="true"
            onClick={() => onTab('home')}
          />
          <section
            key={tab}
            className={'mini-sheet' + (draggingSheet ? ' is-dragging' : '')}
            style={dragY !== 0 ? { transform: `translateY(${Math.round(dragY)}px)` } : undefined}
            role="region"
            aria-labelledby="mini-sheet-title"
            onKeyDown={e => {
              if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); onTab('home') }
            }}
          >
            <div
              className="mini-sheet-head"
              title="向下拖动可关闭抽屉"
              onPointerDown={startPull}
              onPointerMove={movePull}
              onPointerUp={endPull}
              onPointerCancel={endPull}
            >
              <span className="mini-handle" aria-hidden="true"/>
              <div><h2 id="mini-sheet-title" ref={sheetTitle} tabIndex={-1}>{titles[tab]}</h2>
                <button onClick={() => onTab('home')}><X size={13}/>返回画布</button></div>
            </div>
            <div className="mini-sheet-scroll">{panel}</div>
          </section>
        </>}
      </div>
      <nav className="mini-tabbar" aria-label="小程序底部导航">
        <span
          className="mini-tabbar-pill"
          aria-hidden="true"
          style={{ transform: `translateX(${activeIndex * 100}%)` }}
        />
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} ref={id === 'home' ? homeButton : undefined}
          aria-pressed={tab === id} onClick={() => {
            if (id === 'home') scroll.current?.scrollTo({ top: 0, behavior: 'smooth' })
            onTab(id)
          }}><Icon size={20} strokeWidth={1.65}/><span>{label}</span></button>)}
      </nav>
      {notice}
    </div>
  </div>
}
