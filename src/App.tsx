import {
  createRef, useCallback, useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes,
} from 'react'
import { flushSync } from 'react-dom'
import {
  Bookmark, Box, CheckCheck, ChevronDown, ClipboardList, Cloud, Copy, Download, Eye, LockKeyhole, UnlockKeyhole,
  FileImage, FileJson, Grid2X2, Hand, Keyboard, Layers2, Maximize, Minus,
  MousePointer2, Plus, RotateCcw, RotateCw, Scan, Shapes, Trash2, Upload, X, Check, CircleCheck, Smartphone, Ruler,
} from 'lucide-react'
import { Plan } from './Plan'
import { Iso, RoomPreview } from './Iso'
import { FirstPerson, type FirstPersonOrientation } from './FirstPerson'
import { LeftPanel, RightPanel } from './Panels'
import { MiniShell, type MiniTab } from './MiniShell'
import { RentBenchmarkCard } from './RentBenchmarkCard'
import { CustomSelect } from './CustomSelect'
import { CloudVault } from './CloudVault'
import {
  cloudApi,
  type AuthCapabilities,
  type CloudUser,
  type SavedRoomDetail,
  type SavedRoomSummary,
} from './cloudApi'
import { useRentBenchmarks } from './rentBenchmarks'
import { RoomFeatures } from './RoomFeatures'
import { useStageCamera } from './useStageCamera'
import {
  MAX_ITEMS, PRESETS, clampItem, createItem, createPreset, deskFor, diagnose, furnitureFits, newItemId, normalizeRoom,
  parseRoom, rectOf, roomAreas, snap, type FloorLevel, type Item, type Room, type Rotation,
} from './model'
import { checklist, copyText, exportJSON, exportMarkdown, exportPNG } from './files'

const storageKey = 'roomfit-lab.workspace.v6'
const previews = PRESETS.map(p => createPreset(p.id))
const directions = ['东南', '西南', '西北', '东北']
type Angle = 0 | 1 | 2 | 3
type Workspace = { active: string; rooms: Record<string, Room> }

function loadWorkspace(): Workspace {
  for (const version of [6, 5, 4, 3, 2, 1]) try {
    const saved = JSON.parse(localStorage.getItem('roomfit-lab.workspace.v' + version) || 'null')
    if (saved?.rooms && saved.version === version) {
      const rooms: Record<string, Room> = {}
      for (const p of PRESETS) {
        if (!saved.rooms[p.id]) continue
        try { rooms[p.id] = parseRoom(saved.rooms[p.id]) } catch { /* Recover the other rooms individually. */ }
      }
      if (Object.hasOwn(rooms, saved.active)) return { active: saved.active, rooms }
      const first = Object.keys(rooms)[0]
      if (first) return { active: first, rooms }
    }
  } catch { /* A fresh workspace also works with storage disabled. */ }
  const initial = createPreset('loft35')
  return { active: initial.presetId, rooms: { [initial.presetId]: initial } }
}

function IconButton({ label, active, children, ...props }: {
  label: string; active?: boolean
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" title={label} aria-label={label} aria-pressed={active}
    className={'icon-button' + (active ? ' is-active' : '')} {...props}>{children}</button>
}

function replaceItem(room: Room, next: Item): Room {
  const old = room.items.find(i => i.id === next.id)
  if (!old) return room
  const moved = clampItem(next, room)
  const turn = moved.rotation !== old.rotation
  const oldRect = rectOf(old)
  return { ...room, items: room.items.map(item => {
    if (item.id === moved.id) return moved
    if (old.kind !== 'desk' || item.kind !== 'monitor' || item.locked || deskFor(item, room.items, room.loft.enabled)?.id !== old.id) return item
    const dx = item.x - old.x, dy = item.y - old.y
    return clampItem({ ...item,
      x: moved.x + (turn ? oldRect.height - dy - rectOf(item).height : dx),
      y: moved.y + (turn ? dx : dy),
      rotation: turn ? ((item.rotation + 90) % 360) as Rotation : item.rotation,
    }, room)
  }) }
}

export default function App() {
  const [workspace, setWorkspace] = useState(loadWorkspace)
  const room = workspace.rooms[workspace.active]
  const benchmark = useRentBenchmarks(room)
  const [shellMode, setShellMode] = useState<'miniapp' | 'desktop'>('miniapp')
  const [tab, setTab] = useState<MiniTab>('home')
  const mini = shellMode === 'miniapp'
  const report = useMemo(() => diagnose(room), [room])
  const areas = roomAreas(room)
  const [selectedId, setSelected] = useState<string | null>(null)
  const selected = room.items.find(item => item.id === selectedId)
  const [view, setView] = useState<'2d' | '3d' | 'first'>('3d')
  const [floor, setFloor] = useState<FloorLevel>(1)
  const [isoFilter, setIsoFilter] = useState<'all' | FloorLevel>('all')
  const activeFloor = room.loft.enabled ? floor : 1
  const [cameraRevision, setCameraRevision] = useState(0)
  const orientationMemory = useMemo(() => createRef<FirstPersonOrientation>(), [room.presetId, cameraRevision])
  const [angle, setAngle] = useState<Angle>(room.loft.enabled ? 2 : 0)
  const [grid, setGrid] = useState(false)
  const [zones, setZones] = useState(false)
  const { camera, hand, setHand, setStage, dragged, panDown, panMove, panEnd, resetCamera, stepZoom } = useStageCamera()
  const { zoom } = camera
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const planRef = useRef<SVGSVGElement>(null)
  const [exporting, setExporting] = useState(false)
  const [saved, setSaved] = useState(true)
  const [toast, setToast] = useState('')
  const [manualCopy, setManualCopy] = useState('')
  const [vaultOpen, setVaultOpen] = useState(false)
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null)
  const [authCaps, setAuthCaps] = useState<AuthCapabilities>({ passwordAuth: true, emailOtpEnabled: false, emailProvider: null })
  const [cloudRooms, setCloudRooms] = useState<SavedRoomSummary[]>([])
  const [loadingCloudRooms, setLoadingCloudRooms] = useState(false)
  const [activeCloudRoomId, setActiveCloudRoomId] = useState<string | null>(null)
  const [cloudSyncState, setCloudSyncState] = useState<'idle' | 'syncing' | 'synced'>('idle')
  const [sharedPreview, setSharedPreview] = useState<SavedRoomDetail | null>(null)
  const skipAutoSyncRef = useRef(false)
  const skipPrefSyncRef = useRef(true)
  const activeCloudRoom = useMemo(
    () => cloudRooms.find(r => r.id === activeCloudRoomId) ?? null,
    [cloudRooms, activeCloudRoomId],
  )
  const [stageRipples, setStageRipples] = useState<{ id: number; x: number; y: number }[]>([])
  const rippleSeq = useRef(0)
  const spawnStageRipple = (clientX: number, clientY: number, container: HTMLElement) => {
    const rect = container.getBoundingClientRect()
    const id = ++rippleSeq.current
    setStageRipples(prev => [...prev.slice(-4), { id, x: clientX - rect.left, y: clientY - rect.top }])
    window.setTimeout(() => setStageRipples(prev => prev.filter(r => r.id !== id)), 560)
  }
  const dialog = useRef<HTMLDialogElement>(null)
  const notify = useCallback((message: string) => setToast(message), [])
  const refreshCloudRooms = useCallback(async () => {
    setLoadingCloudRooms(true)
    try {
      const res = await cloudApi.listRooms()
      setCloudRooms(res.rooms)
    } catch {
      /* Offline or expired session handled gracefully. */
    } finally {
      setLoadingCloudRooms(false)
    }
  }, [])
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [caps, me] = await Promise.all([
          cloudApi.capabilities().catch(() => ({ passwordAuth: true, emailOtpEnabled: false, emailProvider: null })),
          cloudApi.me().catch(() => ({ user: null, preferences: null, roomCount: 0, favoriteCount: 0 })),
        ])
        if (cancelled) return
        setAuthCaps(caps)
        if (me.user) {
          setCloudUser(me.user)
          if (me.preferences) {
            skipPrefSyncRef.current = true
            benchmark.applyCloudPreferences(me.preferences)
          }
          await refreshCloudRooms()
        }
      } catch { /* Offline local-first mode remains available. */ }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshCloudRooms])
  useEffect(() => {
    const shareSlug = new URLSearchParams(window.location.search).get('share')?.trim()
    if (!shareSlug) return
    let cancelled = false
    void (async () => {
      try {
        const res = await cloudApi.getSharedRoom(shareSlug)
        if (cancelled || !res.sharedRoom.room) return
        const imported = parseRoom(res.sharedRoom.room)
        skipAutoSyncRef.current = true
        setWorkspace(state => ({
          active: imported.presetId,
          rooms: { ...state.rooms, [imported.presetId]: imported },
        }))
        benchmark.selectDistrict(res.sharedRoom.districtId)
        setSharedPreview(res.sharedRoom)
        setActiveCloudRoomId(null)
        setAngle(imported.loft.enabled ? 2 : 0)
        setCameraRevision(n => n + 1)
        notify(`已载入 ${res.sharedRoom.authorName || '好友'} 分享的房型「${res.sharedRoom.title}」`)
      } catch {
        if (!cancelled) notify('分享链接不存在或已关闭。')
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!cloudUser) return
    if (skipPrefSyncRef.current) {
      skipPrefSyncRef.current = false
      return
    }
    const timer = window.setTimeout(() => {
      void cloudApi.savePreferences({
        districtId: benchmark.district.id,
        hubId: benchmark.hub.id,
        meters: benchmark.metro.meters,
        commercialId: benchmark.commercial.id,
      }).catch(() => { /* Keep local preferences silently if offline. */ })
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [cloudUser, benchmark.district.id, benchmark.hub.id, benchmark.metro.meters, benchmark.commercial.id])
  useEffect(() => {
    if (!cloudUser || !activeCloudRoom || sharedPreview) return
    if (skipAutoSyncRef.current) {
      skipAutoSyncRef.current = false
      return
    }
    setCloudSyncState('syncing')
    const timer = window.setTimeout(() => {
      void cloudApi.updateRoom(activeCloudRoom.id, {
        title: activeCloudRoom.title,
        communityTag: activeCloudRoom.communityTag,
        notes: activeCloudRoom.notes,
        isFavorite: activeCloudRoom.isFavorite,
        districtId: benchmark.district.id,
        areaSqm: Number(areas.gross.toFixed(2)),
        monthlyRent: room.lease.monthlyRent || benchmark.price.market,
        roomfitScore: report.score,
        room,
      }).then(res => {
        setCloudRooms(prev => prev.map(item => (item.id === res.room.id ? { ...item, ...res.room } : item)))
        setCloudSyncState('synced')
      }).catch(() => {
        setCloudSyncState('idle')
      })
    }, 1800)
    return () => window.clearTimeout(timer)
  }, [cloudUser, activeCloudRoom, sharedPreview, room, benchmark.district.id, benchmark.price.market, areas.gross, report.score])
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ version: 6, ...workspace }))
      setSaved(true)
    } catch { setSaved(false) }
  }, [workspace])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3600)
    return () => window.clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    if (manualCopy) dialog.current?.showModal()
  }, [manualCopy])
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setMenu(false); menuButton.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  const setRoom = (next: Room) => setWorkspace(state => ({ active: state.active, rooms: { ...state.rooms, [state.active]: next } }))
  const changeItem = (item: Item) => {
    if (!furnitureFits(item, room)) return notify('家具超出房间尺寸，请调整宽度或深度。')
    setRoom(replaceItem(room, item))
  }
  const changeRoom = (next: Room) => {
    const oversized = next.items.find(item => !furnitureFits(item, next))
    if (oversized) return notify(oversized.name + ' 无法放入此尺寸的房间，请先旋转或调整家具。')
    const normalized = normalizeRoom(next, room)
    if (next.loft.enabled !== room.loft.enabled) resetFloors()
    setRoom(normalized)
    if (next.ensuite !== room.ensuite && normalized.ensuite.enabled) {
      const adjusted = (['door', 'window'] as const).filter(key =>
        normalized[key].wall !== next[key].wall || normalized[key].offset !== next[key].offset || normalized[key].width !== next[key].width)
      if (adjusted.length) notify('已自动调整' + adjusted.map(key => key === 'door' ? '房门' : '卧室窗户').join('和') + '，避开独卫隔间。')
    }
  }
  const resetFloors = () => { setFloor(1); setIsoFilter('all'); setSelected(null) }
  const resetRoom = () => {
    const initial = createPreset(workspace.active)
    setRoom(initial)
    resetFloors()
    setAngle(initial.loft.enabled ? 2 : 0)
    resetCamera()
    setCameraRevision(n => n + 1)
    setHand(false)
    notify('已重置当前房型 · ' + initial.name)
  }
  const switchRoom = (id: string) => {
    if (id === workspace.active) return
    setToast('')
    setActiveCloudRoomId(null)
    setCloudSyncState('idle')
    setWorkspace(prev => ({ active: id, rooms: { ...prev.rooms, [id]: prev.rooms[id] || createPreset(id) } }))
    resetFloors(); resetCamera(); setHand(false); setAngle((workspace.rooms[id] || previews.find(r => r.presetId === id))?.loft.enabled ? 2 : 0)
  }
  const moveItem = (id: string, x: number, y: number) => {
    setWorkspace(state => {
      const active = state.rooms[state.active]
      const item = active.items.find(i => i.id === id)
      if (!item || item.locked) return state
      const moved = clampItem({ ...item, x: snap(x), y: snap(y) }, active)
      if (item.x === moved.x && item.y === moved.y) return state
      return { ...state, rooms: { ...state.rooms, [state.active]: replaceItem(active, moved) } }
    })
  }
  const rotate = () => {
    if (!selected || selected.locked) return
    const rect = rectOf(selected)
    if (rect.height > room.width || rect.width > room.length) return notify('当前墙距不足，旋转前请调整家具尺寸。')
    changeItem({ ...selected, rotation: ((selected.rotation + 90) % 360) as Rotation,
      x: snap(rect.x + (rect.width - rect.height) / 2),
      y: snap(rect.y + (rect.height - rect.width) / 2),
    })
  }
  const remove = () => {
    if (!selected || selected.locked) return
    setRoom({ ...room, items: room.items.filter(i => i.id !== selected.id) })
    setSelected(null)
  }
  const duplicate = () => {
    if (!selected || selected.locked) return
    if (room.items.length >= MAX_ITEMS) return notify(`每间房最多支持 ${MAX_ITEMS} 件家具。`)
    const copy = clampItem({ ...selected, id: newItemId(), x: selected.x + 15, y: selected.y + 15 }, room)
    setRoom({ ...room, items: [...room.items, copy] }); setSelected(copy.id)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || menu || manualCopy || vaultOpen ||
          (e.target instanceof HTMLElement && (e.target.closest('input,textarea,select') || e.target.isContentEditable))) return
      if (!selected || view === 'first' || (mini && tab !== 'home') || e.defaultPrevented) return
      if (e.key === 'Escape') { setSelected(null); return }
      if (e.key.toLowerCase() === 'r') { e.preventDefault(); rotate(); return }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); return }
      const arrows: Record<string, number[]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }
      const delta = arrows[e.key]
      if (delta) { e.preventDefault(); moveItem(selected.id, selected.x + delta[0], selected.y + delta[1]) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const importFile = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 5_000_000) throw new Error('方案文件超过 5 MB。')
      const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''))
      const imported = parseRoom(data)
      const id = imported.presetId
      setWorkspace(state => ({ active: id, rooms: { ...state.rooms, [id]: { ...imported, presetId: id } } }))
      resetFloors(); resetCamera(); setAngle(imported.loft.enabled ? 2 : 0); setCameraRevision(n => n + 1); setHand(false); notify('已导入房间方案')
    } catch (error) {
      notify(error instanceof SyntaxError ? '导入失败，文件内容不是有效的 JSON。' :
        '导入失败：' + (error instanceof Error ? error.message : '请检查方案格式。'))
    }
  }
  const exportAction = async (mode: 'png' | 'text' | 'markdown' | 'json') => {
    setMenu(false)
    try {
      if (mode === 'png') {
        flushSync(() => setExporting(true))
        if (!planRef.current) throw new Error('无法读取布局图。')
        await exportPNG(planRef.current, room, report)
        notify('已导出 2× 高清布局图')
      } else if (mode === 'json') {
        exportJSON(room); notify('已导出 JSON 方案')
      } else if (mode === 'markdown') {
        exportMarkdown(room, report); notify('已导出 Markdown 看房报告')
      } else {
        const value = checklist(room, report)
        if (await copyText(value)) notify('完整看房与布局报告已复制')
        else setManualCopy(value)
      }
    } catch { notify('导出失败，请重试。') }
    finally { setExporting(false) }
  }
  const changeView = (mode: typeof view) => {
    if (selected && room.loft.enabled && mode === '3d' && isoFilter !== 'all' && isoFilter !== selected.floor) setIsoFilter(selected.floor)
    if (!selected && mode === '3d' && isoFilter !== 'all') setFloor(isoFilter)
    setView(mode); resetCamera(); setHand(false)
  }
  const selectInScene = (id: string | null) => {
    setSelected(id)
    const target = room.items.find(i => i.id === id)
    if (target && room.loft.enabled) setFloor(target.floor)
  }
  const add = (catalogId: string) => {
    try {
      const item = createItem(catalogId, room, activeFloor)
      setRoom({ ...room, items: [...room.items, item] }); setSelected(item.id); setHand(false)
      if (mini) notify('已添加' + item.name + (room.loft.enabled ? ' · ' + activeFloor + 'F' : ''))
    } catch (error) { notify(error instanceof Error ? error.message : '添加家具失败。') }
  }
  const wallBearing = { top: 0, right: 90, bottom: 180, left: 270 }[room.window.wall]
  const windowBearing = { '北': 0, '东': 90, '南': 180, '西': 270 }[room.window.orientation]
  const northBearing = wallBearing - windowBearing
  const cameraCorner = ((angle + northBearing / 90 + 4) % 4) as Angle

  const switchShell = (mode: typeof shellMode) => { setMenu(false); setTab('home'); setShellMode(mode) }
  const openTab = (next: MiniTab) => { setMenu(false); setTab(next) }
  const returnHome = () => {
    openTab('home')
    resetCamera(); resetFloors(); setHand(false); setAngle(room.loft.enabled ? 2 : 0)
    setCameraRevision(n => n + 1)
  }
  const leftProps = { room, floor: activeFloor, selectedId, onRoomChange: changeRoom, onItemChange: changeItem,
    onAdd: add, onRotate: rotate, onDuplicate: duplicate, onDelete: remove }
  const benchmarkCard = <RentBenchmarkCard benchmark={benchmark} onApply={(monthlyRent, marketRent, message) => {
    setRoom({ ...room, lease: { ...room.lease, rent: monthlyRent, monthlyRent, marketRent } })
    notify(message)
  }}/>
  const rightProps = { room, report, benchmarkCard, onRoomChange: setRoom, onExportReport: () => void exportAction('markdown') }
  const features = <RoomFeatures room={room} onRoomChange={changeRoom}/>
  const actionMenu = menu && <div id="export-menu" className="export-menu" aria-label="方案操作">
    <button onClick={() => { setMenu(false); setVaultOpen(true) }}><Cloud/><span>云端收藏与房型库<small>{cloudUser ? `${cloudUser.displayName} · ${cloudRooms.length} 套方案` : 'Cloudflare D1 持久化'}</small></span></button>
    {mini && <>
      <button onClick={() => { setMenu(false); openTab('home'); resetRoom() }}><RotateCcw/>重置当前房型</button>
      <button onClick={() => { setMenu(false); fileInput.current?.click() }}><Upload/>导入方案</button>
    </>}
    <button onClick={() => void exportAction('png')}><FileImage/><span>导出高清布局图<small>PNG · {room.loft.enabled ? activeFloor + 'F · ' : ''}2× 分辨率</small></span></button>
    <button onClick={() => void exportAction('markdown')}><ClipboardList/><span>下载看房报告<small>Markdown 文件</small></span></button>
    <button onClick={() => void exportAction('text')}><Copy/><span>{mini ? '复制完整看房清单' : '复制报告文本'}</span></button>
    <button onClick={() => void exportAction('json')}><FileJson/><span>{mini ? '导出 JSON' : '导出可编辑方案'}<small>JSON 文件</small></span></button>
  </div>
  const capsule = <div className="mini-capsule-wrap" ref={menuRef}>
    <div className="mini-capsule">
      <button ref={menuButton} aria-label="更多操作" title="更多操作" disabled={exporting} aria-controls="export-menu"
        aria-expanded={menu} onClick={() => setMenu(!menu)}><span aria-hidden="true">···</span></button>
      <i aria-hidden="true"/>
      <button aria-label="返回漫游并重置视角" title="返回漫游并重置视角" onClick={returnHome}>◎</button>
    </div>
    {actionMenu}
  </div>
  const gridTools = <>
    <IconButton label="显示网格" active={grid} onClick={() => setGrid(!grid)}><Grid2X2 /></IconButton>
    {view === '2d' && <IconButton label="显示活动净空区" active={zones} onClick={() => setZones(!zones)}><Shapes /></IconButton>}
  </>
  const canvas = (
    <section className={'canvas-card view-' + view} aria-label="布局画布">
      <div className="canvas-top"><div className="canvas-heading"><div><h2>{room.name}</h2><p>{room.width} × {room.length} cm<span>·</span>朝{room.window.orientation}{room.loft.enabled && <><span>·</span>{room.loft.totalHeight / 100} m 挑高</>}</p></div>
        <span className="canvas-itemcount"><Layers2 size={14} />{room.items.length} 件家具</span>
      </div>
      <div className="canvas-controls">
        <div className="view-switch ios-segmented" aria-label="画布视图">
          <span
            className="ios-seg-thumb"
            aria-hidden="true"
            style={{
              width: 'calc((100% - 6px) / 3)',
              transform: `translateX(${(view === '2d' ? 0 : view === '3d' ? 1 : 2) * 100}%)`,
            }}
          />
          <button className={view === '2d' ? 'active' : ''} aria-pressed={view === '2d'} onClick={() => changeView('2d')}><Scan size={15} />2D 平面</button>
          <button className={view === '3d' ? 'active' : ''} aria-pressed={view === '3d'} onClick={() => changeView('3d')}><Box size={15} />3D 空间</button>
          <button className={view === 'first' ? 'active' : ''} aria-pressed={view === 'first'} onClick={() => changeView('first')}><Eye size={15} />第一视角</button>
        </div>
        {!mini && view !== 'first' && <div className="canvas-toggles">{gridTools}</div>}
      </div>
      </div>
      {view === 'first' ? <FirstPerson key={room.presetId + '-' + cameraRevision} room={room} orientationMemory={orientationMemory}
        floor={activeFloor} onFloorChange={setFloor} active={(!mini || tab === 'home') && !menu && !manualCopy && !vaultOpen}/> : <><div className={'artboard' + (hand ? ' hand-mode' : '') + (grid ? '' : ' grid-off')}>
        {room.loft.enabled && <div className="floor-switch" role="group" aria-label="显示楼层">{view === '2d'
          ? ([1, 2] as const).map(n => <button key={n} aria-pressed={floor === n} onClick={() => {setFloor(n); setSelected(null); resetCamera()}}>{n === 1 ? '1F 一层' : '2F 二层阁楼'}</button>)
          : (['all', 1, 2] as const).map(n => <button key={n} aria-pressed={isoFilter === n} onClick={() => {setIsoFilter(n); if (n !== 'all') setFloor(n); setSelected(null); resetCamera()}}>{n === 'all' ? '全屋双层' : '仅看 ' + n + 'F'}</button>)}</div>}
        {view === '2d' ? <div className="north-mark" title="根据窗户朝向标示正北"><span>N</span><svg viewBox="0 0 19 19" aria-hidden="true" style={{ transform: 'rotate(' + northBearing + 'deg)' }}><path d="m9.5 1 6.5 15-6.5-4.5L3 16z" fill="#59777b"/><path d="m9.5 1 6.5 15-6.5-4.5z" fill="#b7c8c7"/></svg></div> :
          <div className="angle-switch"><IconButton label="逆时针旋转视角" onClick={() => setAngle((angle + 3) % 4 as Angle)}><RotateCcw /></IconButton>
            <CustomSelect
              compact
              ariaLabel="等轴视角方向"
              value={String(angle)}
              options={directions.map((d, i) => ({ value: String(i), label: d }))}
              onChange={v => setAngle(Number(v) as Angle)}
            />
            <IconButton label="顺时针旋转视角" onClick={() => setAngle((angle + 1) % 4 as Angle)}><RotateCw /></IconButton></div>}
        <div className="stage-clip" ref={setStage}
          onPointerDownCapture={e => {
            if (e.button === 0) spawnStageRipple(e.clientX, e.clientY, e.currentTarget)
            panDown(e)
          }}
          onPointerMove={panMove}
          onClickCapture={e => { if (hand || dragged.current) e.stopPropagation(); else if (e.target === e.currentTarget) setSelected(null) }}
          onLostPointerCapture={panEnd} onPointerCancel={panEnd} onPointerUp={panEnd}>
          <div className="drawing">
            {view === '2d'
              ? <Plan floor={activeFloor} room={room} diagnostics={report} selectedId={selectedId} onSelect={selectInScene} onMove={moveItem} grid={grid} zones={zones} zoom={zoom} centerOffset={camera} />
              : <Iso floorFilter={isoFilter} room={room} diagnostics={report} selectedId={selectedId} onSelect={selectInScene} grid={grid} angle={cameraCorner} zoom={zoom} centerOffset={camera} />}
          </div>
          <div className="rf-ripple-layer" aria-hidden="true">
            {stageRipples.map(r => <span key={r.id} className="rf-ripple" style={{ left: r.x, top: r.y }} />)}
          </div>
        </div>
        {selected && <div className="quick-bar" role="toolbar" aria-label="所选家具快捷操作">
          <div className="quick-item"><strong>{selected.name}</strong><small className="num">{selected.width}×{selected.depth} cm</small></div>
          <div className="quick-actions">
            <button type="button" aria-label="切换家具归属" title="切换公寓标配 / 个人添置" onClick={() => {
              const landlord = selected.ownership !== 'landlord'
              changeItem({ ...selected, ownership: landlord ? 'landlord' : 'tenant', locked: landlord })
            }}>{selected.ownership === 'landlord' ? '公寓标配 ¥0' : '个人添置'}</button>
            <button type="button" aria-label={selected.locked ? '解锁' : '锁定'} title={selected.locked ? '解锁（模拟向管家申请撤走）' : '锁定位置'} onClick={() => changeItem({ ...selected, locked: !selected.locked })}>
              {selected.locked ? <UnlockKeyhole /> : <LockKeyhole />}{selected.locked ? '解锁' : '锁定'}</button>
            <button type="button" disabled={selected.locked} onClick={rotate}><RotateCw />旋转 90°</button>
            <button type="button" disabled={selected.locked} onClick={duplicate}><Copy />复制</button>
            <button type="button" disabled={selected.locked} onClick={remove} className="quick-delete"><Trash2 />删除</button>
          </div>
        </div>}
        <div className="canvas-tools">
          {mini && gridTools}
          <IconButton label="选择家具" active={!hand} onClick={() => setHand(false)}><MousePointer2 /></IconButton>
          <IconButton label="平移画布" active={hand} onClick={() => setHand(true)}><Hand /></IconButton>
          <span className="tool-divider" />
          <IconButton label="缩小" disabled={zoom <= 0.5} onClick={() => stepZoom(-.25)}><Minus /></IconButton>
          <span className="zoom-value num">{Math.round(zoom * 100)}%</span>
          <IconButton label="放大" disabled={zoom >= 3.5} onClick={() => stepZoom(.25)}><Plus /></IconButton>
          <span className="tool-divider" />
          <IconButton label="适应画布" onClick={resetCamera}><Maximize /></IconButton>
        </div>
      </div>
      {mini && <div className="mini-canvas-caption"><Ruler size={13}/>{room.width} × {room.length} cm<span>·</span>朝{room.window.orientation}{room.loft.enabled && <><span>·</span>{room.loft.totalHeight / 100} m 挑高</>}</div>}
      <div className="canvas-legend"><span><i className="legend-furniture" />家具</span>{room.loft.enabled && <span><i className="legend-deck" />阁楼夹层</span>}{room.ensuite.enabled && <span><i className="legend-bath" />独立卫浴</span>}
        {room.kitchenette.enabled && <span><i className="legend-counter" />开放厨台</span>}
        {room.balcony.enabled && <span><i className="legend-glass" />生活阳台</span>}
        {view === '2d' && zones && <span><i className="legend-zone" />活动净空</span>}
        {view === '2d' && report.aisles[activeFloor] && <span><i className="legend-aisle" />最窄过道</span>}
        {report.collisionIds.length > 0 && <span><i className="legend-collision" />碰撞区域</span>}</div>
      <div className="shortcuts"><Keyboard size={15} /><span>快捷操作</span><span><kbd>R</kbd> 旋转</span><span><kbd>↑↓←→</kbd> 微调</span><span><kbd>Del</kbd> 删除</span></div></>}
    </section>
  )
  const loadCloudRoom = (detail: SavedRoomDetail) => {
    if (!detail.room) {
      notify('该云端房型数据不完整。')
      return
    }
    try {
      const parsed = parseRoom(detail.room)
      skipAutoSyncRef.current = true
      setWorkspace(state => ({
        active: parsed.presetId,
        rooms: { ...state.rooms, [parsed.presetId]: parsed },
      }))
      benchmark.selectDistrict(detail.districtId)
      setActiveCloudRoomId(detail.id)
      setSharedPreview(null)
      setCloudSyncState('synced')
      resetFloors()
      resetCamera()
      setAngle(parsed.loft.enabled ? 2 : 0)
      setCameraRevision(n => n + 1)
      setHand(false)
      notify(`已从云端载入「${detail.title}」`)
    } catch {
      notify('解析云端房型失败，请重试。')
    }
  }
  const exitSharedPreview = () => {
    setSharedPreview(null)
    const nextUrl = new URL(window.location.href)
    nextUrl.searchParams.delete('share')
    window.history.replaceState({}, '', nextUrl.toString())
  }
  const sharedBanner = sharedPreview && (
    <div className="cv-share-banner" role="region" aria-label="好友分享房型提示">
      <div>
        <strong>正在查看 {sharedPreview.authorName || '好友'} 分享的房型：{sharedPreview.title}</strong>
        <small>{sharedPreview.communityTag ? sharedPreview.communityTag + ' · ' : ''}¥{sharedPreview.monthlyRent.toLocaleString('zh-CN')}/月 · {sharedPreview.areaSqm.toFixed(1)}㎡</small>
      </div>
      <div className="cv-share-banner-actions">
        <button type="button" className="cv-btn compact primary" onClick={() => setVaultOpen(true)}><Bookmark size={12}/>收藏到我的云端</button>
        <button type="button" className="cv-btn compact" onClick={exitSharedPreview}>退出预览</button>
      </div>
    </div>
  )
  const miniCloudActions = (
    <div className="cv-mini-bar" aria-label="云端收藏快捷操作">
      <button type="button" className="cv-mini-btn primary" onClick={() => setVaultOpen(true)}>
        <Bookmark size={13} />
        {activeCloudRoom ? (cloudSyncState === 'syncing' ? '云端同步中…' : '已云端收藏 · 管理') : '收藏此房型'}
      </button>
      <button type="button" className="cv-mini-btn" onClick={() => setVaultOpen(true)}>
        {cloudUser && <i className="cv-dot" aria-hidden="true" />}
        <Cloud size={13} />
        {cloudUser ? `房型库 (${cloudRooms.length})` : '云端登录'}
      </button>
    </div>
  )
  const notice = toast && <div role="status" className="notice"><CheckCheck size={16} />{toast}<button title="关闭提示" aria-label="关闭提示" onClick={() => setToast('')}><X size={14} /></button></div>
  return <>
    {mini ? <MiniShell room={room} tab={tab} onTab={openTab} onPreset={switchRoom} area={areas.net} score={report.score}
      shortDistrict={benchmark.shortName} districtName={benchmark.district.district} rent={benchmark.price.market}
      hubName={benchmark.hub.name} commute={benchmark.selected.commute} features={features}
      cloudActions={miniCloudActions} sharedBanner={sharedBanner}
      onWide={() => switchShell('desktop')} cameraRevision={cameraRevision} capsule={capsule} canvas={canvas} notice={notice}
      panel={tab === 'space' || tab === 'furniture' ? <LeftPanel {...leftProps} section={tab}/> :
        tab === 'risks' || tab === 'rent' ? <RightPanel key={tab} {...rightProps} section={tab}/> : null}/>
      : <div data-shell-mode="desktop">
    <header className="app-header">
      <div className="header-inner">
        <div className="brand"><span className="brand-mark"><img src="./roomfit.svg" width="38" height="38" alt="" /></span><span>RoomFit <b>Lab</b></span><small>v6.0</small></div>
        <div className="header-summary" aria-label="当前房型实时摘要">
          <span className="summary-pill">套内 <b>{areas.gross.toFixed(2)}</b><span className="summary-separator">/</span>净起居 <b>{areas.net.toFixed(2)} m²</b></span>
          <span className={'summary-pill score-pill' + (report.status === '存在硬伤' ? ' risk' : '')}>评分 <b>{report.score}</b></span>
          <span className={'summary-pill budget-pill' + (report.total > room.budget ? ' over' : '')}>{report.total > room.budget ? '预算超支' : '预算剩余'} <b>¥{Math.abs(room.budget - report.total).toLocaleString('zh-CN')}</b></span>
        </div>
        <div className="header-actions">
          <button type="button" className="action-button" onClick={() => setVaultOpen(true)}>
            <Cloud size={15} />
            <span>{cloudUser ? `云端房型库 (${cloudRooms.length})` : '云端收藏 / 登录'}</span>
          </button>
          <button className="action-button mini-mode-toggle" onClick={() => switchShell('miniapp')}><Smartphone size={15}/>小程序视图</button>
          <button type="button" className="action-button reset-button" aria-label="重置当前房型" title="重置当前房型" onClick={resetRoom}><RotateCcw size={15} /><span>重置</span></button>
          <button className="action-button import-button" aria-label="导入方案" title="导入 JSON 方案" onClick={() => fileInput.current?.click()}><Upload size={15} /><span>导入</span></button>
          <div className="export-wrap" ref={menuRef}>
            <button ref={menuButton} className="action-button primary" disabled={exporting} aria-expanded={menu}
              aria-controls="export-menu" onClick={() => setMenu(!menu)}><Download size={15} />{exporting ? '正在导出' : '导出报告'}<ChevronDown size={13} /></button>
            {actionMenu}
          </div>
        </div>
      </div>
    </header>
    <main className="workspace">
      {sharedBanner}
      <section aria-labelledby="page-title" className="room-section">
        <div className="page-intro"><div><h1 id="page-title">租房空间实验室</h1><p>选择户型，摆放家具，提前体验入住后的空间。</p></div>
          <span className={'saved-status' + (!saved ? ' save-error' : '')}><CircleCheck size={14} />{cloudUser && activeCloudRoom ? (cloudSyncState === 'syncing' ? '正在同步到 Cloudflare D1…' : '已实时同步至 Cloudflare D1') : saved ? '已自动保存到本机' : '本地保存不可用'}</span>
        </div>
        <div className="preset-grid" aria-label="房间预设">{PRESETS.map((preset, i) => {
          const active = workspace.active === preset.id
          const draft = workspace.rooms[preset.id] ?? previews[i]
          return <button key={preset.id} className={'preset-card' + (active ? ' selected' : '')}
            aria-pressed={active} aria-label={'切换房型：' + preset.name} onClick={() => switchRoom(preset.id)}>
            <span className={'preset-art variant-' + i}><RoomPreview room={draft} variant={i} /></span>
            <span className="preset-copy"><strong>{preset.name}</strong>
              <small className="num">{draft.width} × {draft.length} cm</small>
              <span className="preset-context">{draft.loft.enabled ? (draft.loft.totalHeight / 100) + ' m 挑高 · 双层' : preset.id === 'custom' ? '自由设定尺寸' : [draft.ensuite.enabled && '独卫', draft.kitchenette.enabled && '厨台', draft.balcony.enabled && '阳台'].filter(Boolean).join(' · ') || '平层 · 单间起居'}</span></span>
            {active && <span className="preset-selected"><Check size={10} strokeWidth={3} /></span>}
          </button>
        })}</div>
        {features}
      </section>
      <div className="workbench">
        <div className="left-column"><LeftPanel {...leftProps}/></div>
        {canvas}
        <div className="right-column"><RightPanel {...rightProps}/></div>
      </div>
    </main>
    {notice}
    </div>}
    <input ref={fileInput} className="sr-only" type="file" tabIndex={-1} aria-label="导入 JSON 方案" accept=".json,application/json"
      onChange={e => { void importFile(e.target.files?.[0]); e.target.value = '' }} />
    {exporting && <div hidden aria-hidden="true"><Plan floor={activeFloor} room={room} diagnostics={report} svgRef={planRef} grid={grid} zones={zones} /></div>}
    <CloudVault
      open={vaultOpen}
      onClose={() => setVaultOpen(false)}
      user={cloudUser}
      capabilities={authCaps}
      rooms={cloudRooms}
      loadingRooms={loadingCloudRooms}
      activeCloudRoom={activeCloudRoom}
      currentRoom={room}
      currentAreaSqm={areas.gross}
      currentScore={report.score}
      currentDistrictId={benchmark.district.id}
      currentDistrictName={benchmark.district.district}
      currentRent={benchmark.price.market}
      districts={benchmark.dataset.areas.map(a => ({ id: a.id, district: a.district }))}
      onAuthSuccess={(user, prefs) => {
        setCloudUser(user)
        if (prefs) {
          skipPrefSyncRef.current = true
          benchmark.applyCloudPreferences(prefs)
        }
        void refreshCloudRooms()
      }}
      onLogout={async () => {
        await cloudApi.logout()
        setCloudUser(null)
        setCloudRooms([])
        setActiveCloudRoomId(null)
        setCloudSyncState('idle')
        notify('已退出云端账号')
      }}
      onRefreshRooms={refreshCloudRooms}
      onLoadRoom={loadCloudRoom}
      onSavedRoom={detail => {
        setCloudRooms(prev => {
          const exists = prev.some(r => r.id === detail.id)
          if (exists) return prev.map(r => (r.id === detail.id ? { ...r, ...detail } : r))
          return [detail, ...prev]
        })
        setActiveCloudRoomId(detail.id)
        setSharedPreview(null)
        setCloudSyncState('synced')
      }}
      onDeletedRoom={id => {
        setCloudRooms(prev => prev.filter(r => r.id !== id))
        if (activeCloudRoomId === id) {
          setActiveCloudRoomId(null)
          setCloudSyncState('idle')
        }
      }}
      onNotify={notify}
    />
    <dialog ref={dialog} className="copy-dialog" onClose={() => setManualCopy('')}>
      <div><h2>完整看房与布局报告</h2><IconButton label="关闭清单" onClick={() => dialog.current?.close()}><X /></IconButton></div>
      <p>浏览器未开放剪贴板权限。选中下方清单即可复制。</p>
      <textarea aria-label="完整看房与布局报告" readOnly value={manualCopy} onFocus={e => e.target.select()} />
    </dialog>
  </>
}
