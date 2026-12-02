import { useEffect, useId, useState, type ReactNode } from 'react'
import {
  Activity, Bath, Check, ChevronDown, ChevronRight,
  CircleAlert, CircleCheck, CircleX, Copy, DoorOpen, Grid2X2, Info,
  Layers3, List, PanelTop, Plus, 
  RotateCw, Ruler, Sofa, Square, Sun, Trash2, Wallet, CookingPot, Blinds,
  LockKeyhole, LockKeyholeOpen, ClipboardCheck, ClipboardCopy,
  type LucideIcon,
} from 'lucide-react'
import { FurnitureSwatch } from './Plan'
import { CustomSelect } from './CustomSelect'
import { CATALOG, CORNER_LABELS, MODE_NAMES, TEMPLATE_NAMES, VIEWING_CHECKS, applyTemplate, customSize, secondFloorHeight, floorBounds,
  defaultStove, withStove, discountLabel, ensuiteLimits, leaseCosts, rectOf, roomAreas, usableWall, type Check as RoomCheck, type Corner,
  type Ensuite, type Item, type Kind, type Lease, type LivingMode, type Orientation, type FloorLevel,
  type Report, type Room, type Template, type ViewingItem, type Wall } from './model'
import './panels.css'

type LeftPanelProps = {
  room: Room
  floor: FloorLevel
  selectedId: string | null
  onRoomChange: (room: Room) => void
  onItemChange: (item: Item) => void
  onAdd: (catalogId: string) => void
  onRotate: () => void
  onDuplicate: () => void
  onDelete: () => void
}

const money = (value: number) => '¥' + value.toLocaleString('zh-CN')
const groupNames = ['卧室', '办公', '客厅', '其他'] as const
type Group = typeof groupNames[number]
const groups: Record<Kind, Group> = {
  bed: '卧室', wardrobe: '卧室', nightstand: '卧室', desk: '办公',
  chair: '办公', monitor: '办公', shelf: '办公', sofa: '客厅', dining: '客厅', mirror: '其他', fridge: '其他',
}
const walls: { value: Wall; label: string }[] = [
  { value: 'top', label: '上侧墙面' }, { value: 'right', label: '右侧墙面' },
  { value: 'bottom', label: '下侧墙面' }, { value: 'left', label: '左侧墙面' },
]
const orientations: Orientation[] = ['南', '东', '西', '北']
const cnMoneyMax = 99_999_999

function PanelHead({ icon: Icon, title, children }: {
  icon: LucideIcon; title: string; children?: ReactNode
}) {
  return <div className="rf-panel-head">
    <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
    <h2>{title}</h2>
    {children && <div className="rf-panel-meta">{children}</div>}
  </div>
}

function NumberField({ label, value, onChange, min = 0, max = cnMoneyMax, unit, prefix, minNote }:
  { label: string; value: number; min?: number; max?: number; unit?: string; prefix?: string; minNote?: string; onChange: (n: number) => void }) {
  const id = useId()
  const precision = prefix === '¥' ? 100 : 1
  const [draft, setDraft] = useState(String(value))
  const [showMinimum, setShowMinimum] = useState(false)
  useEffect(() => { setDraft(String(value)) }, [value])
  const commit = () => {
    const parsed = Number(draft)
    const next = draft.trim() && Number.isFinite(parsed)
      ? Math.max(min, Math.min(max, Math.round(parsed * precision) / precision)) : value
    setShowMinimum(Boolean(minNote && draft.trim() && parsed < min))
    setDraft(String(next))
    if (next !== value) onChange(next)
  }
  return <div className="rf-field">
    <label htmlFor={id}>{label}</label>
    <div className="rf-field-input">
      {prefix && <span>{prefix}</span>}
      <input id={id} type="number" min={min} max={max} step={1 / precision} value={draft}
        title={minNote} aria-describedby={showMinimum && minNote ? id + '-minimum' : undefined}
        onChange={e => {
          const raw = e.target.value
          setShowMinimum(false)
          setDraft(raw)
          const n = Number(raw)
          const rounded = Math.round(n * precision) / precision
          if (raw.trim() && rounded === n && n >= min && n <= max && n !== value) onChange(n)
        }}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      {unit && <span>{unit}</span>}
    </div>
    {showMinimum && minNote && <small role="status" id={id + '-minimum'} className="rf-field-note">{minNote}</small>}
  </div>
}

function SelectField({ label, value, options, onChange, icon: Icon }: {
  label: string; value: string; options: { value: string; label: string }[]
  onChange: (value: string) => void; icon?: LucideIcon
}) {
  const id = useId()
  return <div className="rf-field">
    <label htmlFor={id}>{label}</label>
    <CustomSelect id={id} ariaLabel={label} value={value} options={options} onChange={onChange} icon={Icon} />
  </div>
}

function OpeningControls({ room, type, onRoomChange }: {
  room: Room; type: 'door' | 'window'; onRoomChange: (room: Room) => void
}) {
  const opening = room[type]
  const { start, end } = usableWall(room, opening.wall)
  const noun = type === 'door' ? '房门' : '窗户'
  const id = useId()
  const change = (patch: Partial<Room['door']>) =>
    onRoomChange({ ...room, [type]: { ...opening, ...patch } })
  return <div className="rf-opening">
    <div className="rf-fields-grid">
      <SelectField label={noun + '所在墙'} value={opening.wall} options={walls}
        onChange={wall => change({ wall: wall as Wall })} />
      <NumberField label={noun + '宽度'} value={opening.width} min={30} max={end - start}
        unit="cm" onChange={width => change({ width })} />
    </div>
    <div className="rf-range-label"><label htmlFor={id}>{noun}位置</label>
      <output htmlFor={id}>{opening.offset} cm</output></div>
    <input id={id} className="rf-range" type="range" min={start} max={end - opening.width}
      step="1" value={opening.offset} onChange={e => change({ offset: Number(e.target.value) })} />
  </div>
}

function RoomSettings({ room, onRoomChange }: Pick<LeftPanelProps, 'room' | 'onRoomChange'>) {
  const minWidth = Math.max(180, ...room.items.map(item => rectOf(item).width))
  const minLength = Math.max(room.loft.enabled ? 280 : 180, ...room.items.map(item => rectOf(item).height + (room.loft.enabled && item.floor === 2 ? 100 : 0)))
  const deckDepthMin = Math.max(180, ...room.items.filter(i => i.floor === 2).map(i => rectOf(i).height))
  const areas = roomAreas(room)
  const loft = room.loft
  const changeLoft = (patch: Partial<Room['loft']>) => onRoomChange({ ...room, loft: { ...loft, ...patch } })
  const headroom = secondFloorHeight(room)
  const deckDepthMax = Math.min(360, room.length - 100)
  return <section className="rf-panel">
    <div className="rf-settings-body">
      <fieldset className="bath-options type-options"><legend>空间类型</legend><div>
        <button aria-pressed={!loft.enabled} onClick={() => changeLoft({ enabled: false })}><Square size={15}/>平层</button>
        <button aria-pressed={loft.enabled} onClick={() => changeLoft({ enabled: true })}><Layers3 size={15}/>复式 LOFT</button>
      </div></fieldset>
      <div className="area-summary">
        <div><span>{loft.enabled ? '双层使用面积' : '套内使用面积'}</span><strong>{areas.gross.toFixed(2)} <small>㎡</small></strong></div>
        {loft.enabled && <p>1F {areas.firstFloor.toFixed(2)}㎡ + 2F 阁楼 {areas.secondFloor.toFixed(2)}㎡</p>}
      </div>
      {loft.enabled && <details className="loft-details">
        <summary><span>层高与楼梯</span><small>{loft.totalHeight / 100} m 挑高</small><ChevronDown size={14} /></summary>
        <div className="loft-settings">
          <div className="rf-fields-grid">
            <NumberField label="总层高" value={loft.totalHeight} min={340} max={520} unit="cm" onChange={totalHeight => changeLoft({ totalHeight })}/>
            <NumberField label="一层净高" value={loft.firstFloorHeight} min={200} max={250} unit="cm" onChange={firstFloorHeight => changeLoft({ firstFloorHeight })}/>
          </div>
          <p className={'headroom-output ' + (headroom < 185 ? 'danger' : '')}>二层净高 <strong>{headroom} cm</strong><small>已扣 15 cm 楼板</small></p>
          <div><label className="rf-range-label" htmlFor="deck-depth">阁楼进深占比 <output>{Math.round(loft.mezzanineDepth / room.length * 100)}% · {loft.mezzanineDepth} cm</output></label>
            <input id="deck-depth" className="rf-range" type="range" min={deckDepthMin} max={deckDepthMax} value={loft.mezzanineDepth} onChange={e => changeLoft({ mezzanineDepth: Number(e.target.value) })}/>
          </div>
          <div className="rf-fields-grid">
            <SelectField label="阁楼位置" value={loft.mezzanineWall} options={[{value:'top', label:'靠上侧墙'}, {value:'bottom', label:'靠下侧墙'}]} onChange={v => changeLoft({mezzanineWall: v as 'top' | 'bottom'})}/>
            <SelectField label="楼梯位置" value={loft.stairSide} options={[{value:'left', label:'靠左墙'}, {value:'right', label:'靠右墙'}]} onChange={v => changeLoft({stairSide: v as 'left' | 'right'})}/>
          </div>
          <label className="rf-inline-check"><input type="checkbox" checked={loft.isCommercialLoft} onChange={e => changeLoft({ isCommercialLoft: e.target.checked })}/>商住两用 LOFT</label>
        </div>
      </details>}
      {room.presetId === 'custom' && <>
        <fieldset className="bath-options"><legend>快捷套内面积</legend><div>
          {[10, 20, 30, 40].map(m => <button key={m} type="button" aria-pressed={Math.abs(areas.firstFloor - m) < .1}
            onClick={() => onRoomChange({ ...room, ...customSize(m, room.template) })}>{m}㎡</button>)}
        </div></fieldset>
        <fieldset className="bath-options"><legend>房型样式模板</legend><div className="template-choices">
          {(Object.keys(TEMPLATE_NAMES) as Template[]).map(t => <button key={t} type="button" aria-pressed={room.template === t}
            onClick={() => onRoomChange(applyTemplate(room, t))}>{TEMPLATE_NAMES[t]}</button>)}
        </div></fieldset>
      </>}
      <div className="rf-fields-grid">
        <NumberField label="房间宽度" value={room.width} min={minWidth} max={650} unit="cm"
          minNote={minWidth > 180 ? '现有家具至少需要 ' + minWidth + ' cm 宽度。' : undefined}
          onChange={width => onRoomChange({ ...room, width })} />
        <NumberField label="房间长度" value={room.length} min={minLength} max={900} unit="cm"
          minNote={minLength > 180 ? '现有家具至少需要 ' + minLength + ' cm 长度。' : undefined}
          onChange={length => onRoomChange({ ...room, length })} />
      </div>
      <div className="rf-fields-grid">
        <div className="rf-field"><span className="rf-inline-label">净起居面积</span><div className="rf-area">
          <Ruler size={14} aria-hidden="true" /><strong>{areas.net.toFixed(2)} <small>㎡</small></strong></div></div>
        <SelectField label="窗户朝向" value={room.window.orientation} icon={Sun}
          options={orientations.map(o => ({ value: o, label: '朝' + o }))}
          onChange={o => onRoomChange({ ...room, window: { ...room.window, orientation: o as Orientation } })} />
      </div>
    </div>
    <details className="rf-door-details">
      <summary><DoorOpen size={15} aria-hidden="true" /> 门窗位置设置 <ChevronDown size={14} /></summary>
      <div className="rf-openings-list">
        <OpeningControls room={room} type="door" onRoomChange={onRoomChange} />
        <OpeningControls room={room} type="window" onRoomChange={onRoomChange} />
      </div>
    </details>
  </section>
}

function Amenity({ name, icon: Icon, enabled, onToggle, children }: {
  name: string; icon: LucideIcon; enabled: boolean; onToggle: () => void; children: ReactNode
}) {
  const title = <><Icon size={16} /><strong>{name}</strong></>
  return <section className="rf-panel amenity" aria-label={name + '设置'}>
    {enabled ? <details className="rf-door-details"><summary title={'调整' + name}>{title}<ChevronDown size={13} /></summary>
      <div className="rf-settings-body">{children}</div>
    </details> : <div className="amenity-off">{title}</div>}
    <button type="button" className="bath-toggle" aria-label={name + '开关'} aria-pressed={enabled}
      title={enabled ? '关闭' + name : '开启' + name} onClick={onToggle}><i aria-hidden="true" /></button>
  </section>
}

function EnsuiteSettings({ room, onRoomChange }: Pick<LeftPanelProps, 'room' | 'onRoomChange'>) {
  const bath = room.ensuite
  const limits = ensuiteLimits(room)
  const areas = roomAreas(room)
  const update = (patch: Partial<Ensuite>) => onRoomChange({ ...room, ensuite: { ...bath, ...patch } })
  return <Amenity name="独立卫浴" icon={Bath} enabled={bath.enabled} onToggle={() => update({ enabled: !bath.enabled })}>
      <fieldset className="bath-options"><legend>隔间位置</legend><div className="corner-choices">
        {(Object.keys(CORNER_LABELS) as Corner[]).map(corner => <button key={corner} type="button" aria-pressed={bath.corner === corner}
          onClick={() => update({ corner })}><i aria-hidden="true" className={'corner-glyph ' + corner} />{CORNER_LABELS[corner]}</button>)}
      </div></fieldset>
      <div className="rf-fields-grid">
        <NumberField label="独卫宽度" value={bath.width} min={90} max={limits.maxWidth} unit="cm" onChange={width => update({ width })} />
        <NumberField label="独卫深度" value={bath.depth} min={110} max={limits.maxDepth} unit="cm" onChange={depth => update({ depth })} />
      </div>
      <fieldset className="bath-options"><legend>独卫门位置</legend><div>
        <button type="button" aria-pressed={bath.doorSide === 'vertical'} onClick={() => update({ doorSide: 'vertical' })}>竖墙开门</button>
        <button type="button" aria-pressed={bath.doorSide === 'horizontal'} onClick={() => update({ doorSide: 'horizontal' })}>横墙开门</button>
      </div></fieldset>
      <NumberField label="独卫门宽" value={bath.doorWidth} min={60} max={limits.maxDoorWidth} unit="cm" onChange={doorWidth => update({ doorWidth })} />
      <fieldset className="bath-options"><legend>采光通风</legend><div>
        <button type="button" aria-pressed={bath.hasWindow} onClick={() => update({ hasWindow: true })}>明卫（有窗）</button>
        <button type="button" aria-pressed={!bath.hasWindow} onClick={() => update({ hasWindow: false })}>暗卫（无窗）</button>
      </div></fieldset>
      <dl className="bath-areas"><div><dt>独卫面积</dt><dd>{areas.ensuite.toFixed(2)} m²</dd></div>
        <div><dt>净可用面积</dt><dd>{areas.net.toFixed(2)} m²</dd></div></dl>
  </Amenity>
}

function KitchenSettings({ room, onRoomChange }: Pick<LeftPanelProps, 'room' | 'onRoomChange'>) {
  const kitchen = room.kitchenette, wall = usableWall(room, kitchen.wall)
  const update = (patch: Partial<Room['kitchenette']>) => onRoomChange({ ...room, kitchenette: { ...kitchen, ...patch } })
  const id = useId()
  return <Amenity name="开放厨台" icon={CookingPot} enabled={kitchen.enabled} onToggle={() => update(withStove(room, kitchen.enabled ? 'none' : defaultStove(room.presetId)))}>
      <SelectField label="厨台所在墙" value={kitchen.wall} options={walls} onChange={w => update({ wall: w as Wall })} />
      <div className="rf-fields-grid">
        <NumberField label="厨台长度" value={kitchen.length} min={90} max={Math.min(240, wall.end - wall.start)} unit="cm" onChange={length => update({ length })} />
        <NumberField label="厨台进深" value={kitchen.depth} min={55} max={70} unit="cm" onChange={depth => update({ depth })} />
      </div>
      <div><div className="rf-range-label"><label htmlFor={id}>厨台偏移</label><output htmlFor={id}>{kitchen.offset} cm</output></div>
        <input className="rf-range" id={id} type="range" min={wall.start} max={wall.end - kitchen.length} value={kitchen.offset}
          onChange={e => update({ offset: Number(e.target.value) })} /></div>
      <label className="rf-inline-check"><input type="checkbox" checked={kitchen.hasExhaust} onChange={e => update({ hasExhaust: e.target.checked })} />独立油烟机</label>
  </Amenity>
}
function BalconySettings({ room, onRoomChange }: Pick<LeftPanelProps, 'room' | 'onRoomChange'>) {
  const balcony = room.balcony
  const update = (patch: Partial<Room['balcony']>) => onRoomChange({ ...room, balcony: { ...balcony, ...patch } })
  return <Amenity name="生活阳台" icon={Blinds} enabled={balcony.enabled} onToggle={() => update({ enabled: !balcony.enabled })}>
      <div className="rf-fields-grid"><SelectField label="阳台所在墙" value={balcony.wall} options={walls} onChange={w => update({ wall: w as Wall })} />
        <NumberField label="阳台进深" value={balcony.depth} min={60} max={140} unit="cm" onChange={depth => update({ depth })} /></div>
      <fieldset className="bath-options"><legend>阳台形式</legend><div>
        <button type="button" aria-pressed={balcony.enclosed} onClick={() => update({ enclosed: true })}>封闭阳台</button>
        <button type="button" aria-pressed={!balcony.enclosed} onClick={() => update({ enclosed: false })}>开放阳台</button>
      </div></fieldset>
  </Amenity>
}
function FurnitureLibrary({ onAdd, room, floor }: Pick<LeftPanelProps, 'onAdd' | 'room' | 'floor'>) {
  const [group, setGroup] = useState<Group | '全部'>('全部')
  const entries = group === '全部' ? CATALOG : CATALOG.filter(i => groups[i.kind] === group)
  return <section className="rf-panel rf-catalog">
    <PanelHead icon={Sofa} title="家具目录"><span className="rf-count">{room.loft.enabled ? '添加到 ' + floor + 'F' : CATALOG.length + ' 款'}</span></PanelHead>
    <div className="rf-catalog-tabs" aria-label="家具分类">
      {(['全部', ...groupNames] as const).map(g => <button key={g} type="button" aria-pressed={g === group}
        onClick={() => setGroup(g)}>{g}</button>)}
    </div>
    <div className="rf-catalog-scroll" key={group}>
      {entries.map(entry => {
        return <button key={entry.catalogId} type="button" className="rf-catalog-row"
          onClick={() => onAdd(entry.catalogId)} aria-label={'添加' + entry.name}>
          <span className={'rf-furniture-icon ' + entry.kind}><FurnitureSwatch item={entry} /></span>
          <span className="rf-catalog-info"><strong>{entry.name}</strong>
            <small>{entry.width}×{entry.depth} <span>cm</span><i>·</i>{money(entry.price)}</small></span>
          <span className="rf-add-icon"><Plus size={14} aria-hidden="true" /></span>
        </button>
      })}
    </div>
  </section>
}

function ItemInspector({ room, item, onItemChange, onRotate, onDuplicate, onDelete }:
  Pick<LeftPanelProps, 'room' | 'onItemChange' | 'onRotate' | 'onDuplicate' | 'onDelete'> & { item: Item }) {
  const id = useId()
  const rotated = item.rotation % 180 !== 0
  const bounds = floorBounds(room, item.floor)
  const [name, setName] = useState(item.name)
  useEffect(() => { setName(item.name) }, [item.name])
  return <section className="rf-panel rf-inspector">
    <PanelHead icon={PanelTop} title="家具属性"><span className="rf-selected">{item.ownership === 'landlord' ? '标配 · ¥0' : '个人添置'}</span></PanelHead>
    <div className="rf-settings-body">
      <fieldset className="bath-options"><legend>家具归属</legend><div>
        <button type="button" aria-pressed={item.ownership === 'landlord'} onClick={() => onItemChange({ ...item, ownership: 'landlord', locked: true })}>公寓标配</button>
        <button type="button" aria-pressed={item.ownership === 'tenant'} onClick={() => onItemChange({ ...item, ownership: 'tenant', locked: false })}>个人添置</button>
      </div></fieldset>
      <button type="button" className="rf-lock" aria-label={item.locked ? '解锁家具' : '锁定家具'} aria-pressed={item.locked}
        onClick={() => onItemChange({ ...item, locked: !item.locked })}>{item.locked ? <LockKeyhole size={14} /> : <LockKeyholeOpen size={14} />}
        {item.locked ? (item.ownership === 'landlord' ? '解锁 · 模拟向管家申请撤走' : '解锁家具') : '锁定家具'}</button>
      <fieldset className="rf-inspect-fields" disabled={item.locked}>
      <div className="rf-field">
        <label htmlFor={id}>家具名称</label>
        <div className="rf-field-input"><input id={id} type="text" maxLength={80} value={name}
          onChange={e => { setName(e.target.value); if (e.target.value.trim()) onItemChange({ ...item, name: e.target.value }) }}
          onBlur={() => {
            const normalized = name.trim() || item.name
            setName(normalized)
            if (normalized !== item.name) onItemChange({ ...item, name: normalized })
          }} /></div>
      </div>
      <div className="rf-fields-grid">
        <NumberField label="家具宽度" value={item.width} min={5} max={rotated ? bounds.height : bounds.width}
          unit="cm" onChange={width => onItemChange({ ...item, width })} />
        <NumberField label="家具深度" value={item.depth} min={5} max={rotated ? bounds.width : bounds.height}
          unit="cm" onChange={depth => onItemChange({ ...item, depth })} />
      </div>
      {item.ownership === 'tenant' ? <NumberField label="家具价格" value={item.price} prefix="¥" onChange={price => onItemChange({ ...item, price })} /> :
        <div className="rf-area"><span>租客添置支出</span><strong>¥0</strong></div>}
      </fieldset>
      <div className="rf-edit-actions">
        <button onClick={onRotate} type="button" disabled={item.locked}><RotateCw size={14} />旋转</button>
        <button onClick={onDuplicate} type="button" disabled={item.locked}><Copy size={14} />复制</button>
        <button onClick={onDelete} type="button" className="rf-remove" disabled={item.locked}><Trash2 size={14} />删除</button>
      </div>
    </div>
  </section>
}

export function LeftPanel({ section, ...props }: LeftPanelProps & { section?: 'space' | 'furniture' }) {
  const [active, setActive] = useState(0)
  const item = props.room.items.find(i => i.id === props.selectedId)
  const furniture = section ? section === 'furniture' : active === 1
  const content = furniture ? <>
        {item && <ItemInspector {...props} item={item} key={item.id} />}
        <FurnitureLibrary {...props} />
      </> : <>
        <RoomSettings room={props.room} onRoomChange={props.onRoomChange} />
        <div className="amenities"><h3>固定设施</h3>
          <EnsuiteSettings room={props.room} onRoomChange={props.onRoomChange} />
          <KitchenSettings room={props.room} onRoomChange={props.onRoomChange} />
          <BalconySettings room={props.room} onRoomChange={props.onRoomChange} />
        </div>
      </>
  return <aside className="rf-panel-column rf-left-panel" aria-label="房间和家具设置">
    {section ? <div className="rf-lifecycle-body">{content}</div> :
      <PanelTabs labels={['空间配置', '家具与标配']} name="设置面板" active={active} onChange={setActive}>{content}</PanelTabs>}
  </aside>
}

const statusIcons = { pass: CircleCheck, fail: CircleX, warn: CircleAlert, info: Info } as const
const checkLabels: Record<RoomCheck['level'], string> = {
  pass: '通过', fail: '风险', warn: '注意', info: '提示',
}
const checkPriority = { fail: 0, warn: 1, pass: 2, info: 3 }

function CheckRow({ check }: { check: RoomCheck }) {
  const Icon = statusIcons[check.level]
  const [open, setOpen] = useState(false)
  const id = useId()
  return <div className={'rf-check-row is-' + check.level} data-check={check.id}>
    <button type="button" className="rf-check-button" aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(!open)}>
      <Icon size={16} strokeWidth={1.9} className="rf-check-icon" aria-hidden="true" />
      <strong>{check.title}</strong><span className="rf-level">{checkLabels[check.level]}</span>
      <ChevronRight size={13} className={'rf-check-arrow' + (open ? ' is-open' : '')} aria-hidden="true" />
    </button>
    <p id={id} className="rf-check-detail" hidden={!open}>{check.detail}</p>
  </div>
}

function ReportCard({ room, report, onRoomChange }: { room: Room; report: Report; onRoomChange: (room: Room) => void }) {
  const [expanded, setExpanded] = useState(false)
  const checks = report.checks.filter(c => c.id !== 'budget').sort((a, b) =>
    checkPriority[a.level] - checkPriority[b.level] || Number(b.id.startsWith('loft-')) - Number(a.id.startsWith('loft-')))
  const shown = expanded ? checks : checks.slice(0, 4)
  const tone = report.status === '存在硬伤' ? 'fail' : report.status === '布局舒适' ? 'pass' : 'warn'
  const r = 33
  const circumference = 2 * Math.PI * r
  const areas = roomAreas(room)
  return <section className="rf-panel rf-report">
    <PanelHead icon={Activity} title="空间体检"><span className="rf-live"><i />实时</span></PanelHead>
    <div className="rf-score-row">
      <div className={'rf-gauge is-' + tone} aria-label={'布局评分 ' + report.score + ' 分'}>
        <svg viewBox="0 0 80 80" aria-hidden="true">
          <circle cx="40" cy="40" r={r} className="rf-gauge-track" />
          <circle cx="40" cy="40" r={r} className="rf-gauge-line" transform="rotate(-90 40 40)"
            strokeDasharray={circumference} strokeDashoffset={circumference * (1 - report.score / 100)} />
        </svg>
        <span><strong>{report.score}</strong><small>/ 100</small></span>
      </div>
      <div className="rf-score-label"><p>RoomFit 综合评分</p>
        <span className={'rf-status is-' + tone}>
          {tone === 'pass' ? <Check size={12} /> : <CircleAlert size={12} />} {report.status}
        </span>
      </div>
    </div>
    <div className="rf-occupancy">
      <span><Grid2X2 size={13} />净可用面积占用率</span><strong>{Number(report.occupancy.toFixed(1))}%</strong>
      <progress aria-label="空间占用率" max="100" value={report.occupancy} />
    </div>
    <h3 className="check-heading">检查项目</h3>
    <div className="rf-check-list">
      {shown.map(c => <CheckRow key={c.id} check={c} />)}
    </div>
    {checks.length > 4 && <button type="button" className="rf-check-more" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? '收起体检项目' : '查看全部 ' + checks.length + ' 项体检'}
      <ChevronDown size={13} className={expanded ? 'is-open' : ''} /></button>}
    <div className="rf-settings-body rf-spatial-settings">
      <fieldset className="bath-options"><legend>居住模式</legend><div>
        {(Object.keys(MODE_NAMES) as LivingMode[]).map(mode => <button key={mode} type="button" aria-pressed={room.mode === mode}
          onClick={() => onRoomChange({ ...room, mode })}>{MODE_NAMES[mode].replace(' WFH','')}</button>)}
      </div></fieldset>
    </div>
    <details className="rf-door-details"><summary>面积明细<ChevronDown size={14} /></summary><div className="rf-settings-body">
      <dl className="rf-area-breakdown">
        {([['估算建面参考', areas.advertised], ['实测套内', areas.gross], ['净起居可用', areas.net]] as const).map(([label, n], i) =>
          <div key={label}><dt>{label}</dt><dd>{i === 0 ? '约 ' + n : n.toFixed(2)} <small>㎡</small></dd>
            <span><i style={{ width: Math.min(100, n / areas.advertised * 100) + '%' }} /></span></div>)}
      </dl><p className="rf-hint">建面按一层面积与 72% 得房率估算。净起居扣除厨台、卫浴、阳台{room.loft.enabled && '及楼梯占地'}。</p>
    </div></details>
  </section>
}

function BudgetCard({ room, report }: { room: Room; report: Report }) {
  const { total } = report
  const over = total > room.budget
  const ratio = room.budget ? Math.round(total / room.budget * 100) : total ? 100 : 0
  const costs = leaseCosts(room)
  const totals = groupNames.map(group => ({ group, value: room.items.filter(i => i.ownership === 'tenant' && groups[i.kind] === group)
    .reduce((sum, i) => sum + i.price, 0) })).filter(group => group.value > 0)
  return <section className={'rf-panel rf-budget' + (over ? ' is-over' : '')}>
    <PanelHead icon={Wallet} title="个人添置预算"><span className="rf-meta-muted">{costs.tenantCount} 件</span></PanelHead>
    <div className="rf-budget-body">
      <div className="rf-standard-cost"><LockKeyhole size={13} />公寓标配（{costs.landlordCount} 件 · ¥0）</div>
      <span className="rf-inline-label">个人添置（{costs.tenantCount} 件）／ 预算上限</span>
      <div className="rf-budget-totals"><strong>{money(total)}</strong><span>/ {money(room.budget)}</span></div>
      <progress aria-label="已用预算" max="100" value={Math.min(100, ratio)} />
      <div className="rf-budget-balance"><span>{over ? '超支' : '剩余'} <strong>{money(Math.abs(room.budget - total))}</strong></span>
        <span>{room.budget || !total ? ratio + '%' : '已超支'}</span></div>
      {totals.length > 0 && <div className="rf-breakdown">
        {totals.map(t => <div key={t.group}><span><i data-group={t.group} />{t.group}</span><strong>{money(t.value)}</strong></div>)}
      </div>}
    </div>
    <details className="rf-door-details rf-budget-details">
      <summary><List size={15} aria-hidden="true" />家具采购明细<ChevronDown size={14} /></summary>
      <div className="rf-budget-items">
        {room.items.length ? room.items.map(i => <div key={i.id}><span>{i.name}</span><strong>{i.ownership === 'landlord' ? '标配 · ¥0' : money(i.price)}</strong></div>) :
          <p>添加家具后即可查看明细。</p>}
      </div>
    </details>
  </section>
}

type RoomEditor = Pick<LeftPanelProps, 'room' | 'onRoomChange'>
function LeaseCard({ room, onRoomChange }: RoomEditor) {
  const { lease } = room
  const costs = leaseCosts(room)
  const update = (patch: Partial<Lease>) => onRoomChange({ ...room, lease: { ...lease, ...patch } })
  return <section className="rf-panel">
    <PanelHead icon={Wallet} title="租金与入住成本" />
    <div className="rf-settings-body">
      <dl className="rf-lease-totals"><div><dt>首月入住总掏腰包</dt><dd>{money(costs.upfront)}</dd><small>首期租金＋押金＋添置</small></div>
        <div><dt>月均综合居住成本</dt><dd>{money(costs.monthly)}</dd><small>租金＋水电＋物业宽带</small></div></dl>
      <div className="rf-fields-grid"><NumberField label="月租金" value={lease.monthlyRent} prefix="¥" onChange={monthlyRent => update({ monthlyRent, rent: monthlyRent })} />
        <NumberField label="同地段市场租金" value={lease.marketRent} prefix="¥" min={1} onChange={marketRent => update({ marketRent })} /></div>
      <p className={'rf-policy ' + (costs.discount > 9 ? 'issue' : 'good')}>市场价 {discountLabel(costs.discount)} ·
        {costs.discount > 9 ? ' 高于上海保租房九折参考线' : ' 符合上海保租房九折参考线'}</p>
      <NumberField label="押金月数" value={lease.depositMonths} max={12} unit="个月" onChange={depositMonths => update({ depositMonths })} />
      {lease.depositMonths > 1 && <p className="rf-policy issue">上海保租房押金不得超过 1 个月租金。</p>}
      <fieldset className="bath-options"><legend>付款周期</legend><div>
        {([1, 3, 6] as const).map((n, i) => <button key={n} type="button" aria-pressed={lease.payMonths === n}
          onClick={() => update({ payMonths: n })}>{['月付', '季付', '半年付'][i]}</button>)}
      </div></fieldset>
      {lease.payMonths > 3 && <p className="rf-policy issue">上海保租房预收租金不得超过一个季度。</p>}
      <fieldset className="bath-options"><legend>水电计价</legend><div>
        <button type="button" aria-pressed={lease.utilities === 'residential'} onClick={() => update({ utilities: 'residential' })}>民水民电</button>
        <button type="button" aria-pressed={lease.utilities === 'commercial'} onClick={() => update({ utilities: 'commercial' })}>商水商电</button>
      </div></fieldset>
      <p className="rf-hint">水电约 {money(costs.utilityCost)}/月，按每月 {costs.kwh} 度电和 {costs.water} 吨水估算。商用计价预计每月多花 {money(costs.utilityDelta)}。</p>
      <div className="rf-fields-grid"><NumberField label="物业费" value={lease.propertyFee} prefix="¥" onChange={propertyFee => update({ propertyFee })} />
        <NumberField label="宽带费" value={lease.broadband} prefix="¥" onChange={broadband => update({ broadband })} /></div>
      <p className="rf-hint">上海保租房通常无需另付物业费。宽带及其他服务请核对合同。</p>
      <NumberField label="预算上限" value={room.budget} prefix="¥" onChange={budget => onRoomChange({ ...room, budget })} />
    </div>
    <details className="rf-door-details"><summary>估算口径与上海政策依据<ChevronDown size={14} /></summary>
      <div className="rf-source"><p>水电示例单价为居民电 0.62 元/度、水 4 元/吨，商业电 1.16 元/度、水 7 元/吨。实际支出取决于当地费率、阶梯与用量。</p>
        <p>九折参考线取自上海面向社会供应保租房的试行定价口径，以同地段同品质市场租金为基准。签约时请核对项目公示备案价、当地现行规定与合同。</p>
        <a href="https://www.shanghai.gov.cn/jcsfbggfwzfbz/20230424/68e03c6a542f45d2a6ef0a2f7cd2a29d.html" target="_blank" rel="noreferrer">上海市保障性租赁住房租赁管理办法（试行） ↗</a>
        <a href="https://www.shanghai.gov.cn/bzxzlzfjbzc/20230418/8a0798aa5f444182a33065910f5b272c.html" target="_blank" rel="noreferrer">上海市住房租赁条例 ↗</a>
      </div></details>
  </section>
}
function ViewingCard({ room, onRoomChange, onExportReport }: RoomEditor & { onExportReport: () => void }) {
  const done = room.viewing.filter(v => v.checked).length
  const update = (id: string, patch: Partial<ViewingItem>) =>
    onRoomChange({ ...room, viewing: room.viewing.map(v => v.id === id ? { ...v, ...patch } : v) })
  return <section className="rf-panel"><PanelHead icon={ClipboardCheck} title="现场看房清单" />
    <div className="rf-view-progress"><strong>已现场核验 {done} / 8 项</strong><progress aria-label="看房核验进度" max={8} value={done} /></div>
    <div className="rf-view-list">{VIEWING_CHECKS.map(({ id, title, detail }, index) => {
      const entry = room.viewing[index]
      return <div key={id} className="rf-view-item">
        <label><input type="checkbox" aria-label={'核验' + title} checked={entry.checked} onChange={e => update(id, { checked: e.target.checked })} />{title}</label>
        <p>{detail}</p>
        <div className="rf-view-entry">
          <CustomSelect
            compact
            ariaLabel={'结果' + title}
            placeholder="待核验"
            value={entry.checked ? entry.status : ''}
            options={[
              { value: 'pass', label: '通过' },
              { value: 'issue', label: '有问题' },
            ]}
            onChange={v => update(id, { checked: true, status: v as ViewingItem['status'] })}
          />
          <input aria-label={'备注' + title} type="text" placeholder="现场备注" maxLength={500} value={entry.note} onChange={e => update(id, { note: e.target.value })} /></div>
      </div>
    })}</div>
    <button type="button" className="rf-copy-report" onClick={onExportReport}><ClipboardCopy size={15} />导出完整看房与布局报告</button>
  </section>
}

function PanelTabs({ labels, name, active, onChange, children }: {
  labels: string[]; name: string; active: number; onChange: (i: number) => void; children: ReactNode
}) {
  const id = useId()
  return <>
    <div className="rf-lifecycle-tabs ios-segmented" role="tablist" aria-label={name}>
      <span
        className="ios-seg-thumb"
        aria-hidden="true"
        style={{
          width: `calc((100% - 6px) / ${labels.length})`,
          transform: `translateX(${active * 100}%)`,
        }}
      />
      {labels.map((tab, i) => <button type="button" key={tab} id={id + i} aria-controls={id + '-body'} role="tab"
        aria-selected={active === i} tabIndex={active === i ? 0 : -1} onClick={() => onChange(i)}
        onKeyDown={e => {
          const n = labels.length
          const target = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key]
          if (target === undefined) return
          e.preventDefault()
          onChange(target)
          document.getElementById(id + target)?.focus()
        }}>{tab}</button>)}
    </div>
    <div className="rf-lifecycle-body" role="tabpanel" id={id + '-body'} aria-labelledby={id + active}>{children}</div>
  </>
}
export function RightPanel({ room, report, onRoomChange, onExportReport, benchmarkCard, section }: RoomEditor & {
  report: Report; onExportReport: () => void; benchmarkCard: ReactNode; section?: 'risks' | 'rent'
}) {
  const [active, setActive] = useState(0)
  const risks = <ReportCard room={room} report={report} onRoomChange={onRoomChange} />
  const budget = <>{benchmarkCard}<LeaseCard room={room} onRoomChange={onRoomChange} /><BudgetCard room={room} report={report} /></>
  const viewing = <ViewingCard room={room} onRoomChange={onRoomChange} onExportReport={onExportReport} />
  const labels = section === 'rent' ? ['租金预算', '现场看房'] : ['避坑体检', '租金预算', '看房清单']
  const pages = section === 'rent' ? [budget, viewing] : [risks, budget, viewing]
  return <aside className="rf-panel-column rf-right-panel" aria-label="租房决策">
    {section === 'risks' ? <div className="rf-lifecycle-body">{risks}</div> :
      <PanelTabs labels={labels} name="租房决策阶段" active={active} onChange={setActive}>{pages[active]}</PanelTabs>}
  </aside>
}
