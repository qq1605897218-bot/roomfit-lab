export type Kind = 'bed' | 'desk' | 'chair' | 'wardrobe' | 'nightstand' | 'sofa' | 'monitor' | 'mirror' | 'fridge' | 'shelf' | 'dining'
export type FloorLevel = 1 | 2
export interface LoftConfig {
  enabled: boolean
  totalHeight: number
  firstFloorHeight: number
  mezzanineWall: 'top' | 'bottom'
  mezzanineDepth: number
  stairSide: 'left' | 'right'
  isCommercialLoft: boolean
}
const defaultLoft: LoftConfig = {
  enabled: false, totalHeight: 420, firstFloorHeight: 215, mezzanineWall: 'bottom',
  mezzanineDepth: 260, stairSide: 'right', isCommercialLoft: false,
}
export type Wall = 'top' | 'bottom' | 'left' | 'right'
export type Orientation = '南' | '东' | '西' | '北'
export type Rotation = 0 | 90 | 180 | 270
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
export type Template = 'square' | 'studio' | 'suite' | 'lshape'
export type LivingMode = 'single' | 'couple' | 'wfh'
export type StoveType = 'gas' | 'induction' | 'none'
export interface Kitchenette {
  enabled: boolean
  stoveType: StoveType
  wall: Wall
  offset: number
  length: number
  depth: number
  hasExhaust: boolean
}
export interface Balcony {
  enabled: boolean
  wall: Wall
  depth: number
  enclosed: boolean
}
export interface Lease {
  monthlyRent: number
  /** Retained for v4 layouts and integrations. */
  rent: number
  marketRent: number
  depositMonths: number
  payMonths: 1 | 3 | 6
  utilities: 'residential' | 'commercial'
  propertyFee: number
  broadband: number
}
export interface ViewingItem {
  id: string
  checked: boolean
  status: 'pass' | 'issue'
  note: string
}
export const VIEWING_CHECKS = [
  { id: 'air', title: '甲醛与新装异味', detail: '打开衣柜和床箱闻异味，并核对室内空气检测报告。' },
  { id: 'meter', title: '民水民电核验', detail: '拍下电表编号，核对合同单价与最近一期水电账单。' },
  { id: 'noise', title: '隔音实测', detail: '开闭窗对比主干道噪声，再听电梯井和隔壁讲话声，查看双层玻璃。' },
  { id: 'bath', title: '独卫水压与反味', detail: '同时开龙头、冲马桶，检查水压、地漏防臭与排气扇。' },
  { id: 'signal', title: '手机与 5G 信号', detail: '分别在卫生间、床头和书桌测速，试拨一次电话。' },
  { id: 'light', title: '采光与遮挡', detail: '观察楼间距、低楼层遮挡和午后西晒。' },
  { id: 'commute', title: '早晚高峰真实通勤', detail: '记录步行到地铁、候车和换乘的门到门时间。' },
  { id: 'contract', title: '合同红线核对', detail: '核对押金月数、物业与宽带包含项、退租扣费和退款期限。' },
]
export const MODE_NAMES: Record<LivingMode, string> = { single: '单人独居', couple: '情侣合住', wfh: '居家办公 WFH' }
export const TEMPLATE_NAMES: Record<Template, string> = {
  square: '方正单间', studio: '长条独卫一室户', suite: '带厨卫+阳台套间', lshape: 'L型大单间',
}
export interface Ensuite {
  enabled: boolean
  wetDrySeparated: boolean
  corner: Corner
  width: number
  depth: number
  doorSide: 'horizontal' | 'vertical'
  doorWidth: number
  hasWindow: boolean
}
export const CORNER_LABELS: Record<Corner, string> = {
  'top-left': '左上', 'top-right': '右上', 'bottom-left': '左下', 'bottom-right': '右下',
}

export interface CatalogItem {
  catalogId: string
  name: string
  kind: Kind
  width: number
  depth: number
  height: number
  price: number
}
export interface Item extends CatalogItem {
  floor: FloorLevel
  ownership: 'landlord' | 'tenant'
  locked: boolean
  id: string
  x: number
  y: number
  rotation: Rotation
}
export interface Opening {
  wall: Wall
  offset: number
  width: number
}
export interface Room {
  loft: LoftConfig
  presetId: string
  name: string
  width: number
  length: number
  budget: number
  door: Opening
  ensuite: Ensuite
  kitchenette: Kitchenette
  balcony: Balcony
  template: Template
  mode: LivingMode
  lease: Lease
  viewing: ViewingItem[]
  window: Opening & { orientation: Orientation }
  items: Item[]
}
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}
export interface Aisle {
  value: number
  x1: number
  y1: number
  x2: number
  y2: number
}
export type Level = 'pass' | 'warn' | 'fail' | 'info'
export interface Check {
  id: 'collision' | 'door' | 'aisle' | 'activity' | 'ergo' | 'light' | 'budget' |
    'ensuite-intrusion' | 'ensuite-door' | 'ensuite-living' | 'wet-dry' | 'structure' | 'cooking' | 'storage' | 'drying' | 'living' |
    'loft-headroom' | 'loft-stair' | 'loft-property'
  level: Level
  title: string
  detail: string
}
export interface Report {
  score: number
  status: '布局舒适' | '需核实排风' | '局部紧凑' | '存在硬伤'
  occupancy: number
  total: number
  checks: Check[]
  collisionIds: string[]
  doorIds: string[]
  entryDoorIds: string[]
  ensuiteDoorIds: string[]
  ensuiteIntrusionIds: string[]
  aisle: Aisle | null
  aisles: Record<FloorLevel, Aisle | null>
  stairIds: string[]
}
export const MAX_ITEMS = 256

function stock(catalogId: string, name: string, kind: Kind, width: number, depth: number, height: number, price: number): CatalogItem {
  return { catalogId, name, kind, width, depth, height, price }
}
export const CATALOG: CatalogItem[] = [
  stock('bed120', '1.2m 单人床', 'bed', 120, 200, 50, 900),
  stock('bed150', '1.5m 双人床', 'bed', 150, 200, 50, 1400),
  stock('bed180', '1.8m 大床', 'bed', 180, 200, 55, 1900),
  stock('desk120', '1.2m 电脑桌', 'desk', 120, 60, 75, 450),
  stock('desk140', '1.4m 宽深书桌', 'desk', 140, 75, 75, 780),
  stock('desk160', '1.6m 电竞桌', 'desk', 160, 80, 75, 1100),
  stock('chair', '人体工学椅', 'chair', 65, 65, 110, 890),
  stock('wardrobe-hinged', '平开门衣柜', 'wardrobe', 120, 60, 210, 1200),
  stock('wardrobe-sliding', '推拉门衣柜', 'wardrobe', 150, 60, 210, 1500),
  stock('nightstand', '床头柜', 'nightstand', 45, 40, 50, 180),
  stock('sofa', '双人小沙发', 'sofa', 150, 80, 78, 1300),
  stock('dining75', '橡木圆餐桌', 'dining', 75, 75, 74, 650),
  stock('monitor27', '27" 显示器', 'monitor', 62, 22, 45, 1299),
  stock('monitor32', '32" 4K 显示器', 'monitor', 72, 24, 50, 2299),
  stock('mirror', '全身镜', 'mirror', 45, 35, 170, 160),
  stock('fridge', '迷你冰箱', 'fridge', 50, 55, 120, 799),
  stock('shelf', '开放式书架', 'shelf', 80, 35, 180, 460),
]
const catalogById = new Map(CATALOG.map(product => [product.catalogId, product]))

const defaultEnsuite: Ensuite = {
  enabled: false, wetDrySeparated: true, corner: 'bottom-left', width: 125, depth: 190, doorSide: 'vertical', doorWidth: 70, hasWindow: false,
}
export const STOVE_LABELS: Record<StoveType, string> = { gas: '明火灶台', induction: '电磁炉', none: '无灶台' }
export function defaultStove(presetId: string): Exclude<StoveType, 'none'> {
  return presetId === 'area30' || presetId === 'loft35' ? 'gas' : 'induction'
}
export function withStove(room: Room, stoveType: StoveType): Kitchenette {
  return { ...room.kitchenette, enabled: stoveType !== 'none', stoveType,
    hasExhaust: stoveType === 'gas' || room.kitchenette.hasExhaust }
}
export const PRESETS = [
  { id: 'area10', name: '10㎡ 极简单间', width: 280, length: 360, budget: 3500, rent: 2400 },
  { id: 'area20', name: '20㎡ 独卫一室户', width: 340, length: 580, budget: 5500, rent: 3200 },
  { id: 'area30', name: '30㎡ 舒适阳台户', width: 420, length: 700, budget: 8000, rent: 4400 },
  { id: 'loft35', name: '35㎡ 挑高复式 LOFT', width: 360, length: 560, budget: 8500, rent: 4800 },
  { id: 'custom', name: '自定义房型', width: 320, length: 500, budget: 5000, rent: 2800 },
]
const newViewing = (): ViewingItem[] => VIEWING_CHECKS.map(({ id }) => ({ id, checked: false, status: 'pass', note: '' }))
function defaultLease(rent: number): Lease {
  return { monthlyRent: rent, rent, marketRent: Math.ceil(rent / .86 / 100) * 100, depositMonths: 1, payMonths: 1,
    utilities: 'residential', propertyFee: 0, broadband: 50 }
}
export function leaseCosts(room: Room) {
  const { lease } = room
  const tenant = room.items.filter(i => i.ownership === 'tenant')
  const personal = Math.round(tenant.reduce((sum, i) => sum + i.price, 0) * 100) / 100
  const kwh = { single: 220, couple: 320, wfh: 280 }[room.mode]
  const water = room.mode === 'couple' ? 8 : 5
  const residential = kwh * .62 + water * 4
  const commercial = kwh * 1.16 + water * 7
  const utilityCost = Math.round(lease.utilities === 'residential' ? residential : commercial)
  return { monthly: Math.round((lease.monthlyRent + lease.propertyFee + lease.broadband + utilityCost) * 100) / 100,
    upfront: Math.round((lease.monthlyRent * (lease.payMonths + lease.depositMonths) + personal) * 100) / 100,
    utilityCost, utilityDelta: Math.round(commercial - residential), kwh, water, discount: 10 * lease.monthlyRent / lease.marketRent,
    personal, tenantCount: tenant.length, landlordCount: room.items.length - tenant.length }
}
export function discountLabel(value: number) {
  const rounded = Number(value.toFixed(2))
  if (rounded === 9 && value !== 9) return value > 9 ? '略高于 9 折' : '略低于 9 折'
  return rounded + ' 折'
}

export const snap = (value: number) => Math.round(value / 5) * 5
const limit = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)
const integer = (value: number, min: number, max: number) => limit(Math.round(value), min, max)
function price(value: number) {
  return Math.round(limit(value, 0, 99999999) * 100) / 100
}
export function newItemId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}
function place(catalogId: string, x: number, y: number, rotation: Rotation = 0): Item {
  const product = catalogById.get(catalogId)
  if (!product) throw new Error('家具型号不存在')
  return { ...product, id: newItemId(), x, y, rotation, floor: 1, ownership: 'tenant', locked: false }
}
function standard(catalogId: string, x: number, y: number, rotation: Rotation = 0): Item {
  return { ...place(catalogId, x, y, rotation), ownership: 'landlord', locked: true }
}
export function createPreset(id: string): Room {
  const preset = PRESETS.find(p => p.id === id) ?? PRESETS.find(p => p.id === 'loft35')!
  const studio = preset.id === 'area20', suite = preset.id === 'area30', loft = preset.id === 'loft35'
  const room: Room = {
    loft: { ...defaultLoft, enabled: loft, isCommercialLoft: loft, mezzanineDepth: loft ? 345 : defaultLoft.mezzanineDepth },
    presetId: preset.id, name: preset.name, width: preset.width, length: preset.length, budget: preset.budget,
    template: suite ? 'suite' : studio ? 'studio' : 'square',
    ensuite: { ...defaultEnsuite, enabled: studio || suite, width: suite ? 150 : 125,
      depth: suite ? 210 : 190, hasWindow: suite },
    kitchenette: { enabled: studio || suite, stoveType: studio || suite ? defaultStove(preset.id) : 'none', wall: 'right', offset: preset.length - (suite ? 180 : 130),
      length: suite ? 180 : 130, depth: 60, hasExhaust: true },
    balcony: { enabled: suite, wall: 'top', depth: suite ? 100 : 95, enclosed: true },
    mode: 'single', lease: defaultLease(preset.rent), viewing: newViewing(),
    door: { wall: 'bottom', offset: suite ? 185 : studio ? 150 : preset.width - 100, width: 85 },
    window: { wall: 'top', offset: suite ? 70 : studio ? 90 : 75, width: suite ? 270 : 150, orientation: '南' }, items: [],
  }
  if (loft) {
    room.ensuite = { ...defaultEnsuite, enabled: true, width: 130, depth: 180, hasWindow: true }
    room.kitchenette = { enabled: true, stoveType: 'gas', wall: 'right', offset: 375, length: 175, depth: 60, hasExhaust: true }
    room.door = { wall: 'bottom', offset: 205, width: 85 }
    room.window = { wall: 'left', offset: 12, width: 185, orientation: '南' }
    room.lease.utilities = 'commercial'
    room.items = [
      place('sofa', 12, 5, 270), place('dining75', 172, 264), standard('wardrobe-sliding', 0, 230, 90),
      { ...standard('bed150', 10, 350, 180), floor: 2, name: '亚麻低架双人床', height: 34 },
      { ...place('desk120', 235, 488, 180), floor: 2 }, { ...place('chair', 260, 410, 180), floor: 2 },
    ]
  } else if (studio) {
    room.items = [
      { ...standard('bed150', 0, 0), name: '1.5m 高箱床', height: 58 },
      standard('wardrobe-sliding', 280, 0, 90), standard('fridge', 285, 390),
      place('desk140', 183, 238), place('monitor27', 221, 243), place('chair', 219, 320),
    ]
  } else if (suite) {
    room.items = [standard('bed150', 0, 110), standard('wardrobe-sliding', 360, 105, 90),
      standard('fridge', 365, 460), place('sofa', 0, 390), place('desk140', 240, 350),
      place('monitor32', 272, 356), place('chair', 280, 435), place('mirror', 175, 110)]
  } else if (preset.id === 'area10') {
    room.items = [standard('bed150', 5, 5), standard('wardrobe-hinged', 5, 300, 180),
      place('desk120', 220, 90, 90), place('chair', 155, 155, 90), place('nightstand', 160, 5)]
  }
  return room
}

type RoomGeometry = Pick<Room, 'width' | 'length' | 'ensuite' | 'template'>
export function notchRect(room: Pick<Room, 'width' | 'length' | 'template'>): Rect | null {
  if (room.template !== 'lshape') return null
  const width = Math.round(room.width * .30)
  return { x: room.width - width, y: 0, width, height: Math.round(room.length * .25) }
}
export function usableWall(room: Room, wall: Wall) {
  const notch = notchRect(room)
  return { start: wall === 'right' && notch ? notch.height : 0,
    end: wall === 'top' && notch ? notch.x : wallSpan(room, wall) }
}
export function kitchenetteRect(room: Room): Rect | null {
  const k = room.kitchenette
  if (!k.enabled) return null
  if (k.wall === 'top' || k.wall === 'bottom') {
    return { x: k.offset, y: k.wall === 'top' ? 0 : room.length - k.depth, width: k.length, height: k.depth }
  }
  return { x: k.wall === 'left' ? 0 : room.width - k.depth, y: k.offset, width: k.depth, height: k.length }
}
export function balconyRect(room: Room): Rect | null {
  const b = room.balcony
  if (!b.enabled) return null
  const { start, end } = usableWall(room, b.wall)
  if (b.wall === 'top' || b.wall === 'bottom') {
    return { x: start, y: b.wall === 'top' ? 0 : room.length - b.depth, width: end - start, height: b.depth }
  }
  return { x: b.wall === 'left' ? 0 : room.width - b.depth, y: start, width: b.depth, height: end - start }
}
function fixedSpaces(room: Room): Rect[] {
  return [ensuiteRect(room), kitchenetteRect(room), balconyRect(room), notchRect(room)].filter((r): r is Rect => r !== null)
}

export function secondFloorHeight(room: Room): number {
  return room.loft.totalHeight - room.loft.firstFloorHeight - 15
}
export function mezzanineRect(room: Room): Rect {
  // Geometry is also queried while previewing an edit, before normalizeRoom commits it.
  const length = room.loft.enabled ? integer(room.length, 280, 900) : room.length
  const depth = room.loft.enabled ? integer(room.loft.mezzanineDepth, 180, Math.min(360, length - 100))
    : Math.min(length, room.loft.mezzanineDepth)
  return { x: 0, y: room.loft.mezzanineWall === 'top' ? 0 : length - depth, width: room.width, height: depth }
}
export function floorBounds(room: Room, floor: FloorLevel): Rect {
  return room.loft.enabled && floor === 2 ? mezzanineRect(room) : { x: 0, y: 0, width: room.width, height: room.length }
}
function furnitureBounds(room: Room, floor: FloorLevel): Rect[] {
  const bounds = floorBounds(room, floor)
  const notch = notchRect(room)
  if (floor !== 2 || !room.loft.enabled || !notch || !overlaps(bounds, notch)) return [bounds]
  // A corner cutout leaves two overlapping rectangles in which an item can fit.
  const sections = [{ ...bounds, width: notch.x }]
  const bottom = bounds.y + bounds.height
  if (bottom > notch.height) sections.push({ ...bounds, y: notch.height, height: bottom - notch.height })
  return sections
}
export function stairGeometry(room: Room) {
  const deck = mezzanineRect(room)
  const towardTop = room.loft.mezzanineWall === 'top'
  const edge = towardTop ? deck.y + deck.height : deck.y
  const clearDepth = room.length - deck.height
  const width = Math.min(76, Math.round(room.width * .25))
  const lowerDepth = Math.min(width, Math.round(clearDepth * .24))
  const runDepth = Math.min(300, clearDepth - lowerDepth)
  const runY = towardTop ? edge : edge - runDepth
  const upperDepth = Math.min(width, deck.height)
  const upperY = towardTop ? edge - upperDepth : edge
  const lowerY = towardTop ? runY + runDepth : runY - lowerDepth
  const notch = notchRect(room)
  const rightEdge = notch && Math.min(upperY, lowerY) < notch.height ? notch.x : room.width
  const x = room.loft.stairSide === 'left' ? 0 : rightEdge - width
  return {
    run: { x, y: runY, width, height: runDepth },
    lowerLanding: { x, y: lowerY, width, height: lowerDepth },
    upperLanding: { x, y: upperY, width, height: upperDepth },
    ascendsTo: room.loft.mezzanineWall,
  }
}

function floorObstacles(room: Room, floor: FloorLevel): Rect[] {
  if (!room.loft.enabled) return fixedSpaces(room)
  const stairs = stairGeometry(room)
  if (floor === 1) return [...fixedSpaces(room), stairs.run, stairs.lowerLanding]
  const notch = notchRect(room)
  return notch ? [stairs.upperLanding, notch] : [stairs.upperLanding]
}

export function ensuiteRect(room: RoomGeometry): Rect | null {
  const bath = room.ensuite
  if (!bath.enabled) return null
  return {
    x: bath.corner.endsWith('left') ? 0 : room.width - bath.width,
    y: bath.corner.startsWith('top') ? (bath.corner === 'top-right' ? notchRect(room)?.height ?? 0 : 0) : room.length - bath.depth,
    width: bath.width, height: bath.depth,
  }
}

export function roomAreas(room: Room) {
  const rectArea = (r: Rect | null) => r ? r.width * r.height / 10000 : 0
  const envelope = room.width * room.length
  const notch = notchRect(room)
  const firstFloor = envelope / 10000 - rectArea(notch)
  const deck = mezzanineRect(room)
  const secondFloor = room.loft.enabled ? rectArea(deck) - rectArea(notch && intersection(deck, notch)) : 0
  const gross = firstFloor + secondFloor
  const groundStructures = fixedSpaces(room)
  if (room.loft.enabled) groundStructures.push(stairGeometry(room).run)
  return { firstFloor, secondFloor, gross, advertised: Math.round(firstFloor / .72),
    net: Math.max(0, envelope - floorArea(groundStructures)) / 10000 + secondFloor,
    ensuite: rectArea(ensuiteRect(room)), kitchen: rectArea(kitchenetteRect(room)), balcony: rectArea(balconyRect(room)) }
}

export function customSize(area: number, template: Template) {
  const ratio = { square: 1, studio: .58, suite: .66, lshape: .77 }[template]
  const envelope = area * 10000 / (template === 'lshape' ? .925 : 1)
  const width = integer(Math.sqrt(envelope * ratio), 180, 650)
  const length = integer(envelope / width, 180, 900)
  return { width, length }
}
export function applyTemplate(room: Room, template: Template): Room {
  const dimensions = customSize(roomAreas(room).firstFloor, template)
  const enabled = template === 'studio' || template === 'suite'
  const width = Math.max(dimensions.width, ...room.items.map(i => rectOf(i).width))
  const length = Math.max(dimensions.length, ...room.items.map(i => rectOf(i).height))
  return { ...room, width, length, template,
    ensuite: { ...room.ensuite, enabled, corner: 'bottom-left', hasWindow: template === 'suite' },
    kitchenette: { ...room.kitchenette, enabled,
      stoveType: enabled ? (room.kitchenette.enabled ? room.kitchenette.stoveType : defaultStove(room.presetId)) : 'none',
      wall: 'right', offset: length - room.kitchenette.length },
    balcony: { ...room.balcony, enabled: template === 'suite', wall: 'top' } }
}

export function ensuiteLimits(room: RoomGeometry) {
  const vertical = room.ensuite.doorSide === 'vertical'
  const notch = notchRect(room)
  const maxDoorWidth = Math.min(85, vertical ? room.width - 90 : room.length - 110)
  const swing = integer(room.ensuite.doorWidth, 60, maxDoorWidth)
  return {
    maxWidth: Math.min(220, room.width - (vertical ? swing : 1), notch && room.ensuite.corner === 'top-left' ? notch.x : Infinity),
    maxDepth: Math.min(260, room.length - (vertical ? 1 : swing), room.length - (room.ensuite.corner.endsWith('right') ? notch?.height ?? 0 : 0)),
    maxDoorWidth,
  }
}

// Item positions describe the top-left corner of the rotated footprint.
export function rectOf(item: Item): Rect {
  const sideways = item.rotation === 90 || item.rotation === 270
  return { x: item.x, y: item.y, width: sideways ? item.depth : item.width, height: sideways ? item.width : item.depth }
}
export function furnitureFits(item: Item, room: Room): boolean {
  const footprint = rectOf(item)
  return furnitureBounds(room, item.floor).some(bounds => footprint.width <= bounds.width && footprint.height <= bounds.height)
}
export function clampItem(item: Item, room: Room): Item {
  const sideways = item.rotation === 90 || item.rotation === 270
  return furnitureBounds(room, item.floor).map(bounds => {
    const fitted = { ...item, width: limit(item.width, 5, sideways ? bounds.height : bounds.width),
      depth: limit(item.depth, 5, sideways ? bounds.width : bounds.height), price: price(item.price) }
    const rect = rectOf(fitted)
    fitted.x = integer(item.x, bounds.x, bounds.x + bounds.width - rect.width)
    fitted.y = integer(item.y, bounds.y, bounds.y + bounds.height - rect.height)
    return fitted
  }).sort((a, b) => b.width * b.depth - a.width * a.depth ||
    (a.x - item.x) ** 2 + (a.y - item.y) ** 2 - (b.x - item.x) ** 2 - (b.y - item.y) ** 2)[0]
}
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}
export function deskFor(monitor: Item, items: Item[], loftEnabled = true): Item | undefined {
  if (monitor.kind !== 'monitor') return undefined
  const m = rectOf(monitor)
  return items.find(item => {
    if (item.kind !== 'desk' || (loftEnabled && item.floor !== monitor.floor)) return false
    const d = rectOf(item)
    return m.x >= d.x && m.y >= d.y && m.x + m.width <= d.x + d.width && m.y + m.height <= d.y + d.height
  })
}
export function createItem(catalogId: string, room: Room, floor: FloorLevel = 1): Item {
  if (room.items.length >= MAX_ITEMS) throw new Error('单个房间最多可放置 ' + MAX_ITEMS + ' 件家具。')
  const level = room.loft.enabled ? floor : 1
  const item = { ...place(catalogId, 0, 0), floor: level }
  const levelItems = room.items.filter(i => !room.loft.enabled || i.floor === level)
  const bounds = floorBounds(room, level)
  const structural = floorObstacles(room, level)
  const bathDoor = level === 1 ? ensuiteDoorSector(room) : null
  const entry = level === 1 ? doorSector(room) : null
  if (item.kind === 'monitor') {
    for (const desk of levelItems.filter(i => i.kind === 'desk')) {
      const d = rectOf(desk)
      const mounted = { ...item, rotation: desk.rotation }
      const m = rectOf(mounted)
      mounted.x = snap(d.x + (d.width - m.width) / 2)
      mounted.y = snap(d.y + (d.height - m.height) / 2)
      const footprint = rectOf(mounted)
      if (structural.some(r => overlaps(footprint, r))) continue
      if (bathDoor && insideDoor(footprint, bathDoor)) continue
      if (deskFor(mounted, [desk], room.loft.enabled) && !levelItems.some(i => i.kind === 'monitor' && overlaps(rectOf(i), footprint))) return mounted
    }
  }
  const obstacles = levelItems.map(rectOf)
  let best: Item | null = null
  let bestConflicts = Infinity, bestDistance = Infinity
  for (const rotation of [0, 90] as const) {
    const oriented = { ...item, rotation }
    if (!furnitureFits(oriented, room)) continue
    const r = rectOf(oriented)
    const maxX = bounds.width - r.width, maxY = bounds.height - r.height
    // Include the actual far edge in rooms with dimensions between grid marks.
    for (let row = 0; row <= Math.ceil(maxY / 5); row++) {
      const y = bounds.y + Math.min(row * 5, maxY)
      for (let col = 0; col <= Math.ceil(maxX / 5); col++) {
        const x = Math.min(col * 5, maxX)
        const candidate = { ...r, x, y }
        if (structural.some(r => overlaps(candidate, r))) continue
        const blocksDoor = (entry && insideDoor(candidate, entry)) || (bathDoor && insideDoor(candidate, bathDoor))
        const conflicts = (blocksDoor ? 2 : 0) + (obstacles.some(o => overlaps(candidate, o)) ? 1 : 0)
        const distance = (x - maxX / 2) ** 2 + (y - bounds.y - maxY / 2) ** 2
        if (conflicts > bestConflicts || (conflicts === bestConflicts && distance >= bestDistance)) continue
        bestConflicts = conflicts
        bestDistance = distance
        best = { ...oriented, x, y }
      }
    }
    if (bestConflicts === 0 || item.width === item.depth) break
  }
  if (best) return best
  throw new Error(item.name + '在当前可用空间内放不下，请选择更小的家具。')
}
export function clearanceZone(item: Item): Rect | null {
  const reach = item.kind === 'chair' ? 75 : item.catalogId === 'wardrobe-hinged' ? 50 : 0
  if (!reach) return null
  const r = rectOf(item)
  switch (item.rotation) {
    case 0: return { x: r.x, y: r.y + r.height, width: r.width, height: reach }
    case 90: return { x: r.x - reach, y: r.y, width: reach, height: r.height }
    case 180: return { x: r.x, y: r.y - reach, width: r.width, height: reach }
    case 270: return { x: r.x + r.width, y: r.y, width: reach, height: r.height }
  }
}
export function doorSector(room: Room) {
  const { wall, offset, width: r } = room.door
  const horizontal = wall === 'top' || wall === 'bottom'
  const cx = horizontal ? offset : wall === 'left' ? 0 : room.width
  const cy = horizontal ? (wall === 'top' ? 0 : room.length) : offset
  return {
    cx, cy, r,
    closedX: cx + (horizontal ? r : 0), closedY: cy + (horizontal ? 0 : r),
    openX: cx + (wall === 'left' ? r : wall === 'right' ? -r : 0),
    openY: cy + (wall === 'top' ? r : wall === 'bottom' ? -r : 0),
    sweep: (wall === 'top' || wall === 'right' ? 1 : 0) as 0 | 1,
  }
}
export function ensuiteDoorSector(room: RoomGeometry): ReturnType<typeof doorSector> | null {
  const box = ensuiteRect(room)
  if (!box) return null
  const bath = room.ensuite
  const left = bath.corner.endsWith('left'), top = bath.corner.startsWith('top')
  const vertical = bath.doorSide === 'vertical', r = bath.doorWidth
  const cx = vertical ? (left ? box.x + box.width : box.x) : box.x + (box.width - r) / 2
  const cy = vertical ? box.y + (box.height - r) / 2 : top ? box.y + box.height : box.y
  return {
    cx, cy, r, closedX: cx + (vertical ? 0 : r), closedY: cy + (vertical ? r : 0),
    openX: cx + (vertical ? (left ? r : -r) : 0), openY: cy + (vertical ? 0 : (top ? r : -r)),
    sweep: (vertical ? !left : top) ? 1 : 0,
  }
}
function insideDoor(rect: Rect, door: ReturnType<typeof doorSector>): boolean {
  // Clip to the correct quadrant before testing the nearest point to the hinge.
  const sx = Math.min(door.cx, door.openX, door.closedX), sy = Math.min(door.cy, door.openY, door.closedY)
  if (!overlaps(rect, { x: sx, y: sy, width: door.r, height: door.r })) return false
  const dx = limit(door.cx, rect.x, rect.x + rect.width) - door.cx
  const dy = limit(door.cy, rect.y, rect.y + rect.height) - door.cy
  return dx * dx + dy * dy < door.r * door.r
}

function tightestAisle(items: Item[]): Aisle | null {
  const majorKinds: Kind[] = ['bed', 'wardrobe', 'desk', 'sofa', 'dining']
  const rects = items.filter(item => majorKinds.includes(item.kind)).map(rectOf)
  let best: Aisle | null = null
  for (let i = 0; i < rects.length; i++) {
    const a = rects[i]
    for (let j = i + 1; j < rects.length; j++) {
      const b = rects[j]
      const left = Math.max(a.x, b.x), right = Math.min(a.x + a.width, b.x + b.width)
      const top = Math.max(a.y, b.y), bottom = Math.min(a.y + a.height, b.y + b.height)
      let gap: Aisle | null = null
      if (right > left && top - bottom >= 5) {
        const x = (left + right) / 2
        gap = { value: top - bottom, x1: x, y1: bottom, x2: x, y2: top }
      } else if (bottom > top && left - right >= 5) {
        const y = (top + bottom) / 2
        gap = { value: left - right, x1: right, y1: y, x2: left, y2: y }
      }
      if (gap && (!best || gap.value < best.value)) best = gap
    }
  }
  return best
}

function floorArea(rects: Rect[]): number {
  // Sweep vertical strips to count shared area exactly once.
  const edges = [...new Set(rects.flatMap(r => [r.x, r.x + r.width]))].sort((a, b) => a - b)
  const sorted = [...rects].sort((a, b) => a.y - b.y)
  let area = 0
  for (let i = 0; i < edges.length - 1; i++) {
    const x = edges[i]
    let bottom = 0, covered = 0
    for (const r of sorted) {
      if (r.x > x || r.x + r.width <= x) continue
      covered += Math.max(0, r.y + r.height - Math.max(bottom, r.y))
      bottom = Math.max(bottom, r.y + r.height)
    }
    area += (edges[i + 1] - x) * covered
  }
  return area
}

function availableClearance(item: Item, room: Room, floor: Item[]): number {
  const z = clearanceZone(item)
  if (!z) return Infinity
  let reach = [0, 180].includes(item.rotation) ? z.height : z.width
  const bounds = floorBounds(room, item.floor)
  const walls = { 0: bounds.y + bounds.height - z.y, 90: z.x + z.width - bounds.x,
    180: z.y + z.height - bounds.y, 270: bounds.x + bounds.width - z.x }
  reach = Math.min(reach, walls[item.rotation])
  const obstacles = floor.filter(other => other.id !== item.id).map(rectOf)
  obstacles.push(...floorObstacles(room, item.floor))
  for (const r of obstacles) {
    if (!overlaps(z, r)) continue
    const distances = { 0: r.y - z.y, 90: z.x + z.width - r.x - r.width,
      180: z.y + z.height - r.y - r.height, 270: r.x - z.x }
    reach = Math.min(reach, distances[item.rotation])
  }
  return Math.max(0, reach)
}

function intersection(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y)
  const width = Math.min(a.x + a.width, b.x + b.width) - x
  const height = Math.min(a.y + a.height, b.y + b.height) - y
  return width > 0 && height > 0 ? { x, y, width, height } : null
}

function nearWetWall(bed: Rect, bath: Rect, ensuite: Ensuite): boolean {
  const right = bed.x + bed.width, bottom = bed.y + bed.height
  const bathRight = bath.x + bath.width, bathBottom = bath.y + bath.height
  const gapX = ensuite.corner.endsWith('left') ? bed.x - bathRight : bath.x - right
  const gapY = ensuite.corner.startsWith('top') ? bed.y - bathBottom : bath.y - bottom
  function besidePartition(start: number, end: number, wallStart: number, wallEnd: number, hasDoor: boolean) {
    const from = Math.max(start, wallStart), to = Math.min(end, wallEnd)
    if (from >= to) return false
    const doorStart = (wallStart + wallEnd - ensuite.doorWidth) / 2
    return !hasDoor || from < doorStart || to > doorStart + ensuite.doorWidth
  }
  return (gapX >= 0 && gapX <= 15 && besidePartition(bed.y, bottom, bath.y, bathBottom, ensuite.doorSide === 'vertical'))
    || (gapY >= 0 && gapY <= 15 && besidePartition(bed.x, right, bath.x, bathRight, ensuite.doorSide === 'horizontal'))
}
function lighting(room: Room): Check {
  const w = room.window
  const near: Rect = { x: w.offset, y: w.wall === 'top' ? 0 : room.length - 80, width: w.width, height: 80 }
  if (w.wall === 'left' || w.wall === 'right') {
    Object.assign(near, { x: w.wall === 'left' ? 0 : room.width - 80, y: w.offset, width: 80, height: w.width })
  }
  const nearWindow = room.items.filter(i => overlaps(near, rectOf(i)))
  const desk = nearWindow.some(i => i.kind === 'desk'), bed = nearWindow.some(i => i.kind === 'bed')
  const advice = {
    南: bed ? '朝南窗边的床位日照充足，建议为床头加装遮光帘。' : '朝南窗日照充足，可用透光帘柔化室内光线。',
    东: bed ? '床位靠近朝东窗，晨光较早，建议准备遮光帘。' : '朝东窗晨光充足，可用薄帘调节上午直射光。',
    西: desk ? '书桌靠近朝西窗，午后西晒易让屏幕反光，建议侧向摆桌或加装百叶帘。' : '朝西窗午后日照偏强，建议增加遮阳帘，减少屏幕反光。',
    北: desk ? '朝北窗自然光偏弱，窗边书桌建议配备可调亮度的台灯。' : '朝北窗直射光较少，建议增设局部照明或屏幕挂灯。',
  }
  return { id: 'light', level: w.orientation === '西' && desk ? 'warn' : 'info', title: '朝' + w.orientation + '窗采光建议', detail: advice[w.orientation] }
}

export function diagnose(room: Room): Report {
  const mounts = new Map<string, string>()
  for (const item of room.items) {
    const desk = deskFor(item, room.items, room.loft.enabled)
    if (desk) mounts.set(item.id, desk.id)
  }
  const floor = room.items.filter(item => !mounts.has(item.id))
  const floorOf = (item: Item) => room.loft.enabled ? item.floor : 1
  const ground = room.items.filter(i => floorOf(i) === 1)
  const byLevel: Record<FloorLevel, Item[]> = { 1: floor.filter(i => floorOf(i) === 1), 2: floor.filter(i => floorOf(i) === 2) }
  const footprints = room.items.map(rectOf)
  const collisionIds = new Set<string>(), pairs: string[] = []
  let pairCount = 0
  for (let i = 0; i < room.items.length; i++) {
    const a = room.items[i]
    for (let j = i + 1; j < room.items.length; j++) {
      const b = room.items[j]
      if (floorOf(a) !== floorOf(b)) continue
      if (mounts.get(a.id) === b.id || mounts.get(b.id) === a.id) continue
      if (!overlaps(footprints[i], footprints[j])) continue
      collisionIds.add(a.id)
      collisionIds.add(b.id)
      pairCount++
      if (pairs.length < 3) pairs.push(a.name + '与' + b.name)
    }
  }
  const sector = doorSector(room)
  const blockedDoor = byLevel[1].filter(item => insideDoor(rectOf(item), sector))
  const bath = ensuiteRect(room), bathDoor = ensuiteDoorSector(room)
  const intrusions = bath ? ground.filter(item => overlaps(rectOf(item), bath)) : []
  const blockedBathDoor = bathDoor ? ground.filter(item => insideDoor(rectOf(item), bathDoor)) : []
  for (const item of intrusions) collisionIds.add(item.id)
  const aisles = { 1: tightestAisle(byLevel[1]), 2: tightestAisle(byLevel[2]) }
  const aisle = !aisles[2] || (aisles[1] && aisles[1].value <= aisles[2].value) ? aisles[1] : aisles[2]
  const checks: Check[] = [
    { id: 'collision', level: pairs.length ? 'fail' : 'pass', title: pairs.length ? '家具发生重叠' : '家具摆放无重叠',
      detail: pairs.length ? pairs.join('、') + (pairCount > 3 ? '等 ' + pairCount + ' 组' : '') + '发生重叠，请调整摆放位置。' : '各家具占地互不重叠。' },
    { id: 'door', level: blockedDoor.length ? 'fail' : 'pass', title: blockedDoor.length ? '家具阻挡房门' : '房门开启顺畅',
      detail: blockedDoor.length ? blockedDoor.map(i => i.name).join('、') + '侵入开门范围，建议移出门扇弧线。' : '门扇的 90° 内开范围已留空。' },
  ]
  const wetBed = bath && byLevel[1].some(item => item.kind === 'bed' && nearWetWall(rectOf(item), bath, room.ensuite))
  if (bath) {
    const ventilation = room.ensuite.hasWindow ? '明卫带独立窗，通风防潮条件优良。'
      : '当前为无窗暗卫（大城市公寓常见），看房时务必核实强排换气扇与地漏防臭。'
    const advice = wetBed ? '床头/床体紧贴独卫湿墙，注意防潮与夜间排水隔音，建议用衣柜隔开或调换床位。' : ''
    checks.push(
      { id: 'ensuite-intrusion', level: intrusions.length ? 'fail' : 'pass',
        title: intrusions.length ? '家具侵入独卫隔间' : '独卫隔间占地已留空',
        detail: intrusions.length ? intrusions.map(i => i.name).join('、') + '侵入隔间，家具不能摆入独立卫浴隔间。' : '卧室家具均位于独立卫浴隔间以外。' },
      { id: 'ensuite-door', level: blockedBathDoor.length ? 'fail' : 'pass',
        title: blockedBathDoor.length ? '挡住独卫开门扇区' : '独卫开门顺畅',
        detail: blockedBathDoor.length ? blockedBathDoor.map(i => i.name).join('、') + '挡住独卫开门扇区，请移出门扇弧线。' : '独卫门向卧室开启，90° 门扇范围已留空。' },
      { id: 'ensuite-living', level: wetBed || !room.ensuite.hasWindow ? 'warn' : 'pass',
        title: wetBed ? '床位紧贴独卫湿墙' : room.ensuite.hasWindow ? '明卫通风条件良好' : '暗卫需核实排风',
        detail: advice + ventilation },
      { id: 'wet-dry', level: room.ensuite.wetDrySeparated ? 'pass' : 'warn',
        title: room.ensuite.wetDrySeparated ? '独卫干湿分离，洗浴防潮体验佳' : '普通独卫需防溅',
        detail: room.ensuite.wetDrySeparated ? '淋浴区设玻璃隔断，马桶与洗手盆位于干区。' : '非干湿分离独卫，洗澡易溅湿马桶与地面，建议加装浴帘和挡水条。' },
    )
  }
  const kitchen = kitchenetteRect(room), balcony = balconyRect(room), notch = notchRect(room)
  const structuralProblems: string[] = []
  for (const [name, rect] of [['厨台', kitchen], ['生活阳台', balcony], ['L 型缺口', notch]] as const) {
    if (!rect) continue
    const candidates = rect === notch ? room.items : ground
    for (const i of candidates.filter(i => overlaps(rect, rectOf(i)))) {
      collisionIds.add(i.id)
      structuralProblems.push(i.name + '侵入' + name)
    }
    if (bath && overlaps(rect, bath)) structuralProblems.push('独卫与' + name + '重叠')
    if (bathDoor && insideDoor(rect, bathDoor)) structuralProblems.push(name + '占用独卫开门范围')
    if (insideDoor(rect, sector)) structuralProblems.push(name + '占用入户门开门范围')
  }
  if (kitchen && balcony && overlaps(kitchen, balcony)) structuralProblems.push('厨台与阳台占地重叠')
  if (kitchen || balcony || notch) checks.push({ id: 'structure', level: structuralProblems.length ? 'fail' : 'pass',
    title: structuralProblems.length ? '固定分区边界冲突' : '固定分区边界完整',
    detail: structuralProblems.length ? structuralProblems.join('、') + '。' : '厨台、阳台与房型边界均已预留。' })
  const beds = floor.filter(i => i.kind === 'bed')
  const groundBeds = byLevel[1].filter(i => i.kind === 'bed')
  if (kitchen) {
    const distances = groundBeds.map(i => { const b = rectOf(i)
      return Math.hypot(Math.max(0, kitchen.x - b.x - b.width, b.x - kitchen.x - kitchen.width),
        Math.max(0, kitchen.y - b.y - b.height, b.y - kitchen.y - kitchen.height)) })
    const distance = Math.min(...distances)
    const clearance = distances.length ? '床与厨台边缘净距 ' + Math.round(distance) + ' cm。' +
      (distance < 150 ? '不足 150 cm，烹饪油烟容易串入床品。' : '已达到 150 cm 参考间距。') : '同层未摆床。'
    checks.push({ id: 'cooking', level: distance < 150 || !room.kitchenette.hasExhaust ? 'warn' : 'pass',
      title: STOVE_LABELS[room.kitchenette.stoveType] + (distance < 150 ? '离床过近' : !room.kitchenette.hasExhaust ? '需核实排烟' : '烹饪条件'),
      detail: (room.kitchenette.stoveType === 'gas' ? '双眼明火灶需保持床品远离火源。' : '电磁炉使用平底锅具。') + clearance +
        (room.kitchenette.hasExhaust ? '现场试开油烟机检查排风。' : '未配置独立油烟机，请核实排烟路径。') })
  } else checks.push({ id: 'cooking', level: 'info', title: '无灶台，节省起居空间',
    detail: '可将原厨台位置留作收纳或活动空间，租住预算需计入外卖和外出就餐成本。' })
  const wardrobeWidth = floor.filter(i => i.kind === 'wardrobe').reduce((sum, i) => sum + i.width, 0)
  const storageTarget = room.mode === 'couple' ? 160 : 110
  checks.push({ id: 'storage', level: wardrobeWidth < storageTarget ? 'warn' : 'pass',
    title: wardrobeWidth < storageTarget ? '四季衣物收纳偏紧' : '四季衣物收纳充足',
    detail: '衣柜总宽 ' + wardrobeWidth + ' cm，本模式参考 ' + storageTarget + ' cm。' +
      (wardrobeWidth < storageTarget ? '上海等地换季衣物较多，可选高箱床或增加床下收纳箱。' : '现场核对可挂长衣的净高。') })
  const damp = !balcony && (room.window.orientation === '北' || (bath && !room.ensuite.hasWindow))
  checks.push({ id: 'drying', level: damp ? 'warn' : 'pass', title: damp ? '梅雨季晾晒偏难' : '晾晒与防潮条件',
    detail: damp ? '无生活阳台，且有北向窗或暗卫。建议核对洗烘一体机、除湿机及排水位置。'
      : balcony ? '有独立生活阳台，现场核对晾衣杆承重、排水和通风。' : '没有独立阳台，现场确认室内晾衣位置与换气条件。' })
  if (room.mode === 'couple') {
    const comfortableBed = beds.some(i => i.width >= 150)
    checks.push({ id: 'living', level: !comfortableBed || wardrobeWidth < 140 ? 'warn' : 'pass',
      title: comfortableBed && wardrobeWidth >= 140 ? '双人基础配置齐备' : '双人寝具与储物偏紧',
      detail: '情侣合住建议至少有一张 150 cm 宽床，并预留至少 140 cm 衣柜宽度。' })
  }
  const aisleTarget = room.mode === 'couple' ? 90 : 75
  const aisleLevel = !aisle ? 'info' : aisle.value < 60 ? 'fail' : aisle.value < aisleTarget ? 'warn' : 'pass'
  const aisleTitle = { info: '暂无可测过道', fail: '过道不足 60 cm', warn: '过道净宽偏紧', pass: '过道净宽舒适' }
  const aisleDetail = !aisle ? '沿相对的大件家具边缘测量净宽。' :
    (room.loft.enabled ? (aisle === aisles[2] ? '2F ' : '1F ') : '') + '大件家具间最窄过道 ' + aisle.value + ' cm，本模式建议至少保留 ' + aisleTarget + ' cm 通行空间。'
  checks.push({ id: 'aisle', level: aisleLevel, title: aisleTitle[aisleLevel], detail: aisleDetail })

  const restrictions: string[] = []
  const movable = floor.filter(item => clearanceZone(item))
  for (const item of movable) {
    const reach = availableClearance(item, room, byLevel[floorOf(item)])
    const chair = item.kind === 'chair'
    if (reach < (chair ? 75 : 50)) restrictions.push(item.name + (chair ? '后撤' : '开门') + '净空 ' + reach + ' cm，建议预留 ' + (chair ? 75 : 50) + ' cm。')
  }
  checks.push({ id: 'activity', level: restrictions.length ? 'warn' : movable.length ? 'pass' : 'info',
    title: restrictions.length ? '家具活动空间受限' : movable.length ? '家具活动空间充足' : '暂无活动区需求',
    detail: restrictions.length ? restrictions.join(' ') : '座椅后撤建议预留 75 cm，平开门衣柜前方预留 50 cm。' })

  const monitors = room.items.filter(i => i.kind === 'monitor'), ergonomic: string[] = []
  if (room.mode === 'wfh' && !floor.some(i => i.kind === 'desk' && i.depth >= 75)) ergonomic.push('居家办公建议预留至少 75 cm 深的书桌。')
  for (const monitor of monitors) {
    const desk = room.items.find(i => i.id === mounts.get(monitor.id))
    if (!desk) {
      ergonomic.push(monitor.name + '尚未完整放在书桌上，请先将其移到桌面。')
      continue
    }
    const inches = monitor.catalogId === 'monitor32' ? 32 : 27
    const minimum = (inches === 32 ? 70 : 60) + (room.mode === 'wfh' ? 10 : 0)
    if (desk.depth < minimum) ergonomic.push(inches + ' 寸显示器搭配 ' + desk.depth + ' cm 浅桌视距偏近，建议换 ≥' + minimum + ' cm 桌深或加装悬臂支架。')
  }
  checks.push({ id: 'ergo', level: ergonomic.length ? 'warn' : monitors.length ? 'pass' : 'info',
    title: ergonomic.length ? '桌搭视距需调整' : monitors.length ? '桌搭视距适宜' : '未配置显示器',
    detail: ergonomic.length ? ergonomic.join(' ') : monitors.length ? '书桌进深满足当前显示器的基础视距建议。' : '添加显示器并放在桌面上，即可评估视距。' })
  checks.push(lighting(room))
  const stairIds: string[] = []
  const headroom = secondFloorHeight(room)
  if (room.loft.enabled) {
    const stairs = stairGeometry(room)
    const blocked = room.items.filter(item => {
      const r = rectOf(item)
      return item.floor === 2 ? overlaps(r, stairs.upperLanding) : overlaps(r, stairs.run) || overlaps(r, stairs.lowerLanding)
    })
    const blockedZones = [ensuiteRect(room), kitchenetteRect(room), balconyRect(room)].some(r =>
      r && (overlaps(r, stairs.run) || overlaps(r, stairs.lowerLanding)))
    stairIds.push(...blocked.map(i => i.id))
    const blockedNames = blocked.map(i => i.floor + 'F ' + i.name)
    if (blockedZones) blockedNames.push('一层固定分区')
    checks.unshift(
      { id: 'loft-headroom', title: '二层净高 · ' + headroom + ' cm',
        level: headroom < 185 ? 'fail' : headroom < 205 ? 'warn' : 'pass',
        detail: headroom < 185 ? '二层净高仅 ' + headroom + ' cm，成年人站立易碰头压抑，看房务必实测梁下净高。'
          : headroom < 205 ? '二层净高 ' + headroom + ' cm 偏紧凑，建议选用低矮床架（≤35cm）。'
          : '二层净高 ' + headroom + ' cm，站立活动不压头。' },
      { id: 'loft-stair', title: blockedNames.length ? '楼梯通行受阻' : '楼梯通行顺畅',
        level: blockedNames.length ? 'fail' : 'pass', detail: blockedNames.length
          ? blockedNames.join('、') + '占用梯段或楼梯口，请留出上下楼的通行空间。'
          : '一层梯段、起步区和二层到达平台均已留空。' },
    )
    if (room.loft.isCommercialLoft) checks.splice(2, 0, { id: 'loft-property', level: 'warn', title: '商住 LOFT 签约核验',
      detail: '商住两用 LOFT 常见商水商电与居住证办理限制，签约前务必核实物业费与电费单价。' })
  }
  const total = leaseCosts(room).personal
  const over = total > room.budget
  const balance = Math.abs(Math.round((total - room.budget) * 100) / 100).toLocaleString('zh-CN')
  checks.push({ id: 'budget', level: over ? 'fail' : 'pass', title: over ? '采购预算超支' : '采购预算可控',
    detail: over ? '超支 ¥' + balance + '，建议调整采购选型或提高预算。' : '预算剩余 ¥' + balance + '。' })
  const deductions: Record<Check['id'], number> = { collision: 22, door: 24, aisle: aisleLevel === 'fail' ? 15 : 8,
    activity: 8, ergo: room.mode === 'wfh' ? 14 : 8, light: 4, budget: 8, 'ensuite-intrusion': 22, 'ensuite-door': 20,
    'ensuite-living': 4, 'wet-dry': 3, structure: 18, cooking: 7, storage: 6, drying: 5, living: 8,
    'loft-headroom': headroom < 185 ? 18 : 5, 'loft-stair': 20, 'loft-property': 0 }
  const issues = checks.filter(c => c.level === 'fail' || (c.level === 'warn' && c.id !== 'loft-property'))
  const score = Math.max(0, 100 - issues.reduce((sum, check) => sum + deductions[check.id], 0))
  const entryDoorIds = blockedDoor.map(i => i.id), ensuiteDoorIds = blockedBathDoor.map(i => i.id)
  const doorIds = [...new Set([...entryDoorIds, ...ensuiteDoorIds])]
  let status: Report['status'] = '布局舒适'
  if (collisionIds.size || doorIds.length || score < 60 || checks.some(c => c.level === 'fail' && c.id.startsWith('loft-'))) status = '存在硬伤'
  else if (issues.length === 1 && issues[0].id === 'ensuite-living' && !wetBed && !room.ensuite.hasWindow) status = '需核实排风'
  else if (issues.length) status = '局部紧凑'
  const structures = fixedSpaces(room)
  if (room.loft.enabled) structures.push(stairGeometry(room).run)
  const occupied = ([1, 2] as const).reduce((sum, level) => {
    const rects = byLevel[level].map(rectOf)
    const obstacles = level === 1 ? structures : notch ? [notch] : []
    const inside = obstacles.flatMap(s => rects.map(r => intersection(r, s))).filter((r): r is Rect => r !== null)
    return sum + floorArea(rects) - floorArea(inside)
  }, 0)
  const usable = roomAreas(room).net * 10000
  return { score, status, total, checks, collisionIds: [...collisionIds], doorIds, entryDoorIds, ensuiteDoorIds,
    ensuiteIntrusionIds: intrusions.map(i => i.id), aisle, aisles, stairIds, occupancy: usable > 0 ? Math.round(1000 * occupied / usable) / 10 : 0 }
}

export function wallSpan(room: Pick<Room, 'width' | 'length'>, wall: Wall) {
  return wall === 'top' || wall === 'bottom' ? room.width : room.length
}
function normalizeOpening<T extends Opening>(opening: T, room: Room): T {
  const { start, end } = usableWall(room, opening.wall)
  const width = integer(opening.width, 30, end - start)
  return { ...opening, width, offset: integer(opening.offset, start, end - width) }
}

function windowStrip(room: Room, w: Opening): Rect {
  if (w.wall === 'top' || w.wall === 'bottom') {
    return { x: w.offset, y: w.wall === 'top' ? 0 : room.length - 1, width: w.width, height: 1 }
  }
  return { x: w.wall === 'left' ? 0 : room.width - 1, y: w.offset, width: 1, height: w.width }
}

function relocateOpening(room: Room, original: Opening, fits: (opening: Opening) => boolean): Opening {
  if (fits(original)) return original
  const opposite: Record<Wall, Wall> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }
  const walls = new Set<Wall>([original.wall, opposite[original.wall], 'top', 'right', 'bottom', 'left'])
  for (const width of new Set([original.width, Math.min(original.width, 85), Math.min(original.width, 60), 30])) {
    for (const wall of walls) {
      const maxOffset = wallSpan(room, wall) - width
      if (maxOffset < 0) continue
      const start = Math.min(original.offset, maxOffset)
      // Search outwards along the current wall before trying another facade.
      for (let delta = 0; delta <= Math.max(start, maxOffset - start); delta++) {
        for (const offset of delta ? [start - delta, start + delta] : [start]) {
          if (offset < 0 || offset > maxOffset) continue
          const opening = { wall, offset, width }
          if (fits(opening)) return opening
        }
      }
    }
  }
  return original
}

export function normalizeRoom(room: Room, previous?: Room): Room {
  const fitted: Room = { ...room, width: integer(room.width, 180, 650),
    length: integer(room.length, room.loft.enabled ? 280 : 180, 900), budget: price(room.budget) }
  fitted.loft = { ...room.loft, totalHeight: integer(room.loft.totalHeight, 340, 520),
    firstFloorHeight: integer(room.loft.firstFloorHeight, 200, 250),
    mezzanineDepth: room.loft.enabled ? mezzanineRect(fitted).height : integer(room.loft.mezzanineDepth, 180, 360) }
  const limits = ensuiteLimits(fitted)
  fitted.ensuite = { ...room.ensuite,
    width: integer(room.ensuite.width, 90, limits.maxWidth),
    depth: integer(room.ensuite.depth, 110, limits.maxDepth),
    doorWidth: integer(room.ensuite.doorWidth, 60, limits.maxDoorWidth) }
  const kitchenWall = usableWall(fitted, room.kitchenette.wall)
  const counterLength = integer(room.kitchenette.length, 90, Math.min(240, kitchenWall.end - kitchenWall.start))
  const stoveType = room.kitchenette.enabled ? room.kitchenette.stoveType : 'none'
  fitted.kitchenette = { ...room.kitchenette, enabled: stoveType !== 'none', stoveType, length: counterLength, depth: integer(room.kitchenette.depth, 55, 70),
    offset: integer(room.kitchenette.offset, kitchenWall.start, kitchenWall.end - counterLength) }
  fitted.balcony = { ...room.balcony, depth: integer(room.balcony.depth, 60, 140) }
  fitted.door = normalizeOpening(room.door, fitted)
  fitted.window = normalizeOpening(room.window, fitted)
  const fixed = floorObstacles(fitted, 1)
  if (fixed.length) {
    fitted.door = relocateOpening(fitted, fitted.door, door => !fixed.some(r => insideDoor(r, doorSector({ ...fitted, door }))))
  }
  const { door } = fitted
  const bath = ensuiteRect(fitted), notch = notchRect(fitted)
  const bedroomWindow = relocateOpening(fitted, fitted.window, win => ![bath, notch].some(r => r && overlaps(windowStrip(fitted, win), r)) &&
    (win.wall !== door.wall || win.offset >= door.offset + door.width || win.offset + win.width <= door.offset))
  fitted.window = { ...fitted.window, ...bedroomWindow }
  let deckShift = 0
  if (fitted.loft.enabled && previous?.loft.enabled) {
    if (fitted.loft.mezzanineWall !== previous.loft.mezzanineWall) {
      deckShift = mezzanineRect(fitted).y - mezzanineRect(previous).y
    } else if (fitted.loft.mezzanineWall === 'bottom') {
      deckShift = fitted.length - previous.length
    }
  }
  fitted.items = room.items.map(item => clampItem(item.floor === 2 && deckShift ? { ...item, y: item.y + deckShift } : item, fitted))
  return fitted
}

// JSON is treated as untrusted both on import and when restoring a saved session.
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('房间数据的结构不正确。')
  return value as Record<string, unknown>
}
function numeric(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(label + '应为 ' + min + ' 至 ' + max + ' 之间的数值。')
  }
  return value
}
function stringField(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 512) throw new Error(label + '格式不正确。')
  return value.trim()
}
function enumField<T extends string | number>(value: unknown, choices: readonly T[], label: string): T {
  if (!choices.includes(value as T)) throw new Error(label + '不受支持。')
  return value as T
}
function flag(value: unknown, label: string) {
  if (typeof value !== 'boolean') throw new Error(label + '格式不正确。')
  return value
}
function parseEnsuite(value: unknown): Ensuite {
  if (value === undefined) return { ...defaultEnsuite }
  const obj = record(value)
  return {
    enabled: flag(obj.enabled, '独卫开关'), corner: enumField(obj.corner, Object.keys(CORNER_LABELS) as Corner[], '独卫位置'),
    wetDrySeparated: flag(obj.wetDrySeparated ?? true, '淋浴隔断'),
    width: numeric(obj.width, '独卫宽度', 90, 220), depth: numeric(obj.depth, '独卫进深', 110, 260),
    doorSide: enumField(obj.doorSide, ['horizontal', 'vertical'] as const, '独卫开门墙面'),
    doorWidth: numeric(obj.doorWidth, '独卫门宽', 60, 85), hasWindow: flag(obj.hasWindow, '独卫窗户'),
  }
}
export function parseRoom(raw: unknown): Room {
  const source = record(raw)
  if ('version' in source && ![1, 2, 3, 4, 5, 6].includes(Number(source.version))) throw new Error('此布局文件版本不受支持。')
  const data = 'room' in source ? record(source.room) : source
  const width = numeric(data.width, '房间宽度', 180, 650), length = numeric(data.length, '房间长度', 180, 900)
  const opening = (rawOpening: unknown): Opening => {
    const obj = record(rawOpening)
    const wall = enumField(obj.wall, ['top', 'bottom', 'left', 'right'] as const, '墙面')
    const span = wallSpan({ width, length }, wall)
    const openingWidth = numeric(obj.width, '门窗宽度', 30, span)
    return { wall, width: openingWidth, offset: numeric(obj.offset, '门窗偏移', 0, span - openingWidth) }
  }
  if (!Array.isArray(data.items)) throw new Error('缺少有效的家具列表。')
  if (data.items.length > MAX_ITEMS) throw new Error('单个房间最多支持 ' + MAX_ITEMS + ' 件家具。')
  const ids = new Set<string>()
  const items: Item[] = data.items.map(entry => {
    const i = record(entry)
    const catalogId = stringField(i.catalogId, '家具型号')
    const product = catalogById.get(catalogId)
    if (!product) throw new Error('无法识别的家具型号：' + catalogId)
    if (i.kind !== product.kind) throw new Error('家具类别与型号不匹配。')
    const id = stringField(i.id, '家具编号')
    if (ids.has(id)) throw new Error('布局文件含重复的家具编号。')
    ids.add(id)
    const rotation = enumField(i.rotation, [0, 90, 180, 270] as const, '家具旋转角度')
    const sideways = rotation === 90 || rotation === 270
    const w = numeric(i.width, '家具宽度', 5, sideways ? length : width)
    const d = numeric(i.depth, '家具进深', 5, sideways ? width : length)
    return { ...product, id, name: stringField(i.name, '家具名称'), width: w, depth: d,
      floor: enumField(i.floor ?? 1, [1, 2] as const, '家具楼层'),
      ownership: enumField(i.ownership ?? 'tenant', ['landlord', 'tenant'] as const, '家具归属'),
      locked: flag(i.locked ?? (i.ownership === 'landlord'), '家具锁定'),
      height: numeric(i.height, '家具高度', 1, 1000), price: numeric(i.price, '价格', 0, 99999999),
      x: numeric(i.x, '家具横向位置', 0, width - (sideways ? d : w)),
      y: numeric(i.y, '家具纵向位置', 0, length - (sideways ? w : d)), rotation }
  })
  const win = record(data.window)
  const legacy = ['compact', 'studio', 'office', 'bj-ensuite', 'sh-studio', 'gz-compact']
  const presetId = legacy.includes(String(data.presetId)) ? 'custom' : enumField(data.presetId, PRESETS.map(p => p.id), '房间场景')
  const preset = PRESETS.find(p => p.id === presetId)!
  const defaults = defaultLease(preset.rent)
  const lease = data.lease === undefined ? defaults : record(data.lease)
  const monthlyRent = numeric(lease.monthlyRent ?? lease.rent, '月租金', 0, 99999999)
  const k = data.kitchenette === undefined ? { enabled: false, wall: 'right', offset: Math.max(0, length - 130),
    length: 130, depth: 60, hasExhaust: true, stoveType: 'none' } : record(data.kitchenette)
  const b = data.balcony === undefined ? { enabled: false, wall: 'top', depth: 95, enclosed: true } : record(data.balcony)
  const walls = ['top', 'right', 'bottom', 'left'] as const
  const loft = data.loft === undefined ? defaultLoft : record(data.loft)
  let viewing = newViewing()
  if (data.viewing !== undefined) {
    if (!Array.isArray(data.viewing) || data.viewing.length !== VIEWING_CHECKS.length) throw new Error('现场看房记录应为八项。')
    const entries = data.viewing.map(record)
    viewing = viewing.map(item => {
      const entry = entries.find(e => e.id === item.id)
      if (!entry || typeof entry.note !== 'string' || entry.note.length > 500) throw new Error('看房项目或备注无效。')
      return { ...item, checked: flag(entry.checked, '核验状态'), status: enumField(entry.status, ['pass', 'issue'] as const, '核验结果'), note: entry.note }
    })
  }
  const normalized = normalizeRoom({
    loft: { enabled: flag(loft.enabled, '复式开关'), totalHeight: numeric(loft.totalHeight, '总层高', 340, 520),
      firstFloorHeight: numeric(loft.firstFloorHeight, '一层净高', 200, 250),
      mezzanineWall: enumField(loft.mezzanineWall, ['top', 'bottom'] as const, '阁楼位置'),
      mezzanineDepth: numeric(loft.mezzanineDepth, '阁楼进深', 180, 360),
      stairSide: enumField(loft.stairSide, ['left', 'right'] as const, '楼梯位置'),
      isCommercialLoft: flag(loft.isCommercialLoft, '商住属性') },
    presetId, template: enumField(data.template ?? 'square', Object.keys(TEMPLATE_NAMES) as Template[], '房型模板'),
    mode: enumField(data.mode ?? 'single', Object.keys(MODE_NAMES) as LivingMode[], '居住模式'), viewing,
    lease: { monthlyRent, rent: monthlyRent, marketRent: numeric(lease.marketRent, '市场租金', 1, 99999999),
      depositMonths: numeric(lease.depositMonths, '押金月数', 0, 12), payMonths: enumField(lease.payMonths, [1, 3, 6] as const, '付款周期'),
      utilities: enumField(lease.utilities, ['residential', 'commercial'] as const, '水电计价'),
      propertyFee: numeric(lease.propertyFee, '物业费', 0, 99999999), broadband: numeric(lease.broadband, '宽带费', 0, 99999999) },
    kitchenette: { enabled: flag(k.enabled, '厨台开关'), wall: enumField(k.wall, walls, '厨台墙面'),
      stoveType: enumField(k.stoveType ?? defaultStove(presetId), ['gas', 'induction', 'none'] as const, '灶台类型'),
      offset: numeric(k.offset, '厨台偏移', 0, Math.max(width, length)), length: numeric(k.length, '厨台长度', 90, 240),
      depth: numeric(k.depth, '厨台深度', 55, 70), hasExhaust: flag(k.hasExhaust, '独立油烟机') },
    balcony: { enabled: flag(b.enabled, '阳台开关'), wall: enumField(b.wall, walls, '阳台墙面'),
      depth: numeric(b.depth, '阳台深度', 60, 140), enclosed: flag(b.enclosed, '封闭阳台') },
    name: stringField(data.name, '房间名称'), width, length,
    budget: numeric(data.budget, '预算', 0, 99999999), door: opening(data.door), ensuite: parseEnsuite(data.ensuite),
    window: { ...opening(win), orientation: enumField(win.orientation, ['南', '东', '西', '北'] as const, '朝向') }, items,
  })
  const changedSize = normalized.items.find((item, i) => item.width !== items[i].width || item.depth !== items[i].depth)
  if (changedSize) throw new Error(changedSize.name + '的尺寸超出所在楼层可用范围，请核对布局文件。')
  return normalized
}
