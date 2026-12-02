import { balconyRect, deskFor, ensuiteRect, floorBounds, kitchenetteRect, mezzanineRect, notchRect, rectOf, stairGeometry, usableWall, type FloorLevel, type Item, type Rect, type Room, type Wall } from './model'
import { bathArchitecture } from './Plan'

export type Point = [number, number]
export type World = [number, number, number]
export function normalizeYaw(degrees: number) {
  const angle = degrees % 360
  if (angle > 180) return angle - 360
  if (angle < -180) return angle + 360
  return angle
}
export const NEAR = 15
const HALF_FOV = 34 * Math.PI / 180
export const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
export const center = (r: Rect): Point => [r.x + r.width / 2, r.y + r.height / 2]
export const inside = ([x, y]: Point, r: Rect, margin = 0) => x > r.x - margin && x < r.x + r.width + margin && y > r.y - margin && y < r.y + r.height + margin
export function wallPoint(room: Room, wall: Wall, along: number, inset: number): Point {
  if (wall === 'top') return [along, inset]
  if (wall === 'bottom') return [along, room.length - inset]
  if (wall === 'left') return [inset, along]
  return [room.width - inset, along]
}
export function itemPoint(item: Item, x: number, y: number): Point {
  if (item.rotation === 90) return [item.x + item.depth - y, item.y + x]
  if (item.rotation === 180) return [item.x + item.width - x, item.y + item.depth - y]
  if (item.rotation === 270) return [item.x + y, item.y + item.width - x]
  return [item.x + x, item.y + y]
}
export function loftSections(room:Room) {
  const deck=mezzanineRect(room),stairs=stairGeometry(room),notch=notchRect(room)
  const edge=stairs.ascendsTo==='top'?deck.y+deck.height:deck.y
  const edgeWidth=notch&&edge<notch.height?notch.x:room.width
  const railSpans=[[0,stairs.run.x],[stairs.run.x+stairs.run.width,edgeWidth]].filter(([a,b])=>b>a)
  const overlap=notch?Math.max(0,Math.min(deck.y+deck.height,notch.height)-deck.y):0
  const decks:Rect[]=overlap&&notch?[
    {...deck,width:notch.x,height:overlap},
    {...deck,y:deck.y+overlap,height:deck.height-overlap},
  ].filter(part=>part.height>0):[deck]
  return {deck,decks,stairs,edge,railSpans}
}

// Split the footprint at each fixture edge so overlapping fixtures are excluded only once.
function livingCenter(footprint: Rect, structures: Rect[]): Point {
  const edges = (axis: 'x' | 'y', size: 'width' | 'height') => {
    const start = footprint[axis], end = start + footprint[size]
    return [...new Set([start, end, ...structures.flatMap(r => [r[axis], r[axis] + r[size]])])]
      .filter(value => value >= start && value <= end).sort((a, b) => a - b)
  }
  const xs = edges('x', 'width'), ys = edges('y', 'height')
  let area = 0, sumX = 0, sumY = 0
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < ys.length; j++) {
    const x = (xs[i] + xs[i-1]) / 2, y = (ys[j] + ys[j-1]) / 2
    if (structures.some(r => inside([x, y], r))) continue
    const weight = (xs[i] - xs[i-1]) * (ys[j] - ys[j-1])
    area += weight
    sumX += x * weight
    sumY += y * weight
  }
  return area ? [sumX / area, sumY / area] : center(footprint)
}

const WALL_MARGIN = 22
const expand = (r: Rect, margin: number): Rect => ({
  x: r.x-margin, y: r.y-margin, width: r.width+2*margin, height: r.height+2*margin,
})

function closestStandingPoint(target: Point, bounds: Rect, blockers: Rect[]): Point | null {
  // The nearest point in an axis-aligned free region has either a target coordinate
  // or a boundary coordinate on each axis. This also finds very narrow passages.
  const xs = [target[0], ...blockers.flatMap(r => [r.x, r.x+r.width]), bounds.x, bounds.x+bounds.width]
  const ys = [target[1], ...blockers.flatMap(r => [r.y, r.y+r.height]), bounds.y, bounds.y+bounds.height]
  let best: Point | null = null, cost = Infinity
  for (const x of xs) for (const y of ys) {
    if (x < bounds.x || x > bounds.x+bounds.width || y < bounds.y || y > bounds.y+bounds.height) continue
    const distance = (x-target[0])**2 + (y-target[1])**2
    if (distance < cost && !blockers.some(r => inside([x,y], r))) {
      best = [x,y]
      cost = distance
    }
  }
  return best
}

export function walkingFloor(room: Room, floor: FloorLevel) {
  const footprint = floorBounds(room, floor)
  const bounds = expand(footprint, -WALL_MARGIN)
  const notch = notchRect(room)
  const fixtures = (floor === 1 ? [ensuiteRect(room), kitchenetteRect(room)] : []).filter((r): r is Rect => !!r)
  const structures = notch ? [...fixtures, notch] : [...fixtures]
  const blockers = [...fixtures.map(r => expand(r, 2)), ...(notch ? [expand(notch, WALL_MARGIN)] : [])]
  const balcony = floor === 1 && balconyRect(room)
  if (balcony) structures.push(balcony)
  if (room.loft.enabled) {
    const stairs = stairGeometry(room)
    structures.push(...(floor === 1 ? [stairs.run, stairs.lowerLanding] : [stairs.upperLanding]))
  }
  const target = livingCenter(footprint, structures)
  const furniture = room.items.filter(i => (!room.loft.enabled || i.floor === floor) && i.kind !== 'monitor')
    .map(i => expand(rectOf(i), 12))
  const home = closestStandingPoint(target, bounds, [...blockers, ...furniture])
    ?? closestStandingPoint(target, bounds, blockers)
  const aim: Point = floor === 2
    ? [room.width/2, room.loft.mezzanineWall === 'bottom' ? 0 : room.length]
    : wallPoint(room, room.window.wall, room.window.offset + room.window.width/2, 0)
  const heading = home ? Math.atan2(aim[0]-home[0], home[1]-aim[1]) : 0
  return {footprint, bounds, fixtures, notch, blockers, home, heading, floor}
}
export type WalkingFloor = ReturnType<typeof walkingFloor>

export function validPosition(pos: Point, layout: WalkingFloor) {
  const {bounds, blockers} = layout
  return pos[0] >= bounds.x && pos[0] <= bounds.x+bounds.width &&
    pos[1] >= bounds.y && pos[1] <= bounds.y+bounds.height && !blockers.some(r => inside(pos, r))
}

export function walk(pos: Point, layout: WalkingFloor, yaw: number, forward: number, right: number): Point {
  const angle = layout.heading + yaw*Math.PI/180
  const dx = forward*Math.sin(angle) + right*Math.cos(angle)
  const dy = -forward*Math.cos(angle) + right*Math.sin(angle)
  const {bounds, blockers} = layout
  // Sweep both axes. The unobstructed component can slide along a wall, while a
  // held control or a long frame can never jump across a fixture.
  let x = clamp(pos[0]+dx, bounds.x, bounds.x+bounds.width)
  for (const r of blockers) {
    if (pos[1] <= r.y || pos[1] >= r.y+r.height) continue
    if (dx > 0 && pos[0] <= r.x) x = Math.min(x, r.x)
    if (dx < 0 && pos[0] >= r.x+r.width) x = Math.max(x, r.x+r.width)
  }
  let y = clamp(pos[1]+dy, bounds.y, bounds.y+bounds.height)
  for (const r of blockers) {
    if (x <= r.x || x >= r.x+r.width) continue
    if (dy > 0 && pos[1] <= r.y) y = Math.min(y, r.y)
    if (dy < 0 && pos[1] >= r.y+r.height) y = Math.max(y, r.y+r.height)
  }
  return x === pos[0] && y === pos[1] ? pos : [x,y]
}

export function makeCamera(room: Room, layout: WalkingFloor, pos: Point) {
  const base = layout.floor === 2 ? room.loft.firstFloorHeight+15 : 0
  const localEye = Math.min(162, layout.floor === 2 ? room.loft.totalHeight-base-12 : 200)
  const [x,y] = pos, r = layout.footprint
  const clearance = Math.min(x-r.x, y-r.y, r.x+r.width-x, r.y+r.height-y)
  const surfaceClearance = layout.blockers.reduce((nearest, b) => Math.min(nearest,
    Math.hypot(Math.max(0,b.x-x,x-b.x-b.width), Math.max(0,b.y-y,y-b.y-b.height))), clearance)
  return {pos, heading: layout.heading, eye: base+localEye, base, pitch: layout.floor === 2 ? .32 : .145,
    loft: room.loft.enabled, surfaceClearance}
}
export type Camera = ReturnType<typeof makeCamera>
export function cameraTransform(camera: Camera, yaw: number, width: number, height: number, fpZoom = 1, pitchDeg = 0) {
  const angle = camera.heading + yaw * Math.PI / 180
  const effectivePitch = clamp(camera.pitch - pitchDeg * Math.PI / 180, -82 * Math.PI / 180, 82 * Math.PI / 180)
  const s = Math.sin(angle), c = Math.cos(angle), sp = Math.sin(effectivePitch), cp = Math.cos(effectivePitch)
  const horizontalFocal = width/(2*Math.tan(camera.loft ? Math.PI*.24 : HALF_FOV))
  const baseFocal = camera.loft ? Math.min(horizontalFocal, height/(2*Math.tan(.56))) : horizontalFocal
  const focal = baseFocal * fpZoom
  const horizontal = width / (2 * focal), vertical = height / (2 * focal)
  // Keep every corner of the near plane inside the room even with a wall directly behind the eye.
  const near = Math.min(NEAR, Math.max(.05, (camera.surfaceClearance ?? Infinity) * .9 / Math.hypot(1,horizontal,vertical)))
  // Camera space is (right, up, forward). All clipping happens BEFORE the perspective divide.
  const toCamera = ([x,y,z]: World): World => {
    const dx = x-camera.pos[0], dy = y-camera.pos[1], dz = z-camera.eye
    const forward = dx*s - dy*c
    return [dx*c + dy*s, dz*cp + forward*sp, forward*cp - dz*sp]
  }
  const planes: ((p: World) => number)[] = [p => p[2]-near, p => p[2]*horizontal+p[0], p => p[2]*horizontal-p[0], p => p[2]*vertical+p[1], p => p[2]*vertical-p[1]]
  const screen = ([x,y,depth]: World): Point => [width/2 + focal*x/depth,height/2 - focal*y/depth]
  return { toCamera, planes, screen, focal }
}
export function interpolate(a: World, b: World, t: number): World {
  return [a[0] + (b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
}
// Sutherland–Hodgman. A partially visible convex face yields an ordered convex polygon.
export function clipPolygon(vertices: World[], distance: (p: World) => number): World[] {
  if (!vertices.length) return vertices
  const result: World[] = []
  let a = vertices[vertices.length-1], da = distance(a)
  for (const b of vertices) {
    const db = distance(b)
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) result.push(interpolate(a,b,da/(da-db)))
    if (db >= 0) result.push(b)
    a=b; da=db
  }
  return result
}
export type Obstacle = { rect: Rect, floor: number, top: number, id?: string, transparent?: boolean }
export function obstaclesForRoom(room: Room): Obstacle[] {
  const obstacles = room.items.map(i => {
    const base=room.loft.enabled&&i.floor===2?room.loft.firstFloorHeight+15:0
    const floor = base+(deskFor(i,room.items,room.loft.enabled)?.height ?? 0)
    return { id:i.id, rect:rectOf(i), floor, top:floor+i.height }
  })
  const segments: Obstacle[] = []
  const add = (rect: Rect | null, top: number, floor=0) => { if(rect) segments.push({rect,top,floor}) }
  const edge = ([ax,ay]: Point,[bx,by]: Point,top: number,floor=0,transparent=false) =>
    segments.push({rect:{ x:Math.min(ax,bx)-.7, y:Math.min(ay,by)-.7, width:Math.abs(ax-bx)+1.4, height:Math.abs(ay-by)+1.4 },top,floor,transparent})
  add(kitchenetteRect(room),85); add(notchRect(room),room.loft.enabled?room.loft.totalHeight:275)
  const bath = bathArchitecture(room)
  if (bath) {
    const ceiling=room.loft.enabled?room.loft.firstFloorHeight:275
    bath.walls.forEach(([a,b]) => edge(a,b,ceiling)); const d = bath.door; edge([d.cx,d.cy],[d.closedX,d.closedY],ceiling,205)
  }
  if(room.loft.enabled) {
    const {decks,stairs,edge:y,railSpans}=loftSections(room),level=room.loft.firstFloorHeight+15
    for(const part of decks)add(part,level,room.loft.firstFloorHeight)
    for(const [a,b] of railSpans)edge([a,y],[b,y],level+90,level,true)
    for(let i=0;i<12;i++) {
      const run=stairs.run,step=run.height/12,dy=stairs.ascendsTo==='bottom'?i:11-i
      add({x:run.x,y:run.y+dy*step,width:run.width,height:step},(i+1)*level/12)
    }
  }
  if (balconyRect(room)) {
    const {wall,depth} = room.balcony
    const {start,end} = usableWall(room,wall)
    // One leaf is slid aside, leaving the second half passable.
    edge(wallPoint(room,wall,start,depth),wallPoint(room,wall,(start+end)/2,depth),228,0,true)
  }
  return [...segments,...obstacles]
}
function rayRect(p: Point, dx: number, dy: number, r: Rect): [number, number] | null {
  let near = -Infinity, far = Infinity
  for (const [origin, dir, low, high] of [[p[0],dx,r.x,r.x+r.width],[p[1],dy,r.y,r.y+r.height]]) {
    if (Math.abs(dir)<1e-9) { if(origin<low || origin>high) return null; continue }
    const a=(low-origin)/dir, b=(high-origin)/dir
    near=Math.max(near,Math.min(a,b)); far=Math.min(far,Math.max(a,b))
  }
  return far>=Math.max(near,0) ? [Math.max(near,0),far] : null
}
export function cameraMetrics(room: Room, camera: Camera, yaw: number, obstacles: Obstacle[]) {
  const angle=camera.heading+yaw*Math.PI/180
  const limits=floorBounds(room, camera.base ? 2 : 1)
  const bath=camera.base ? null : ensuiteRect(room)
  function measure(offset: number, sightline: boolean) {
    const dx=Math.sin(angle+offset), dy=-Math.cos(angle+offset)
    // An upstairs sightline can extend over the deck edge; walking clearance cannot.
    const bounds=sightline ? {x:0,y:0,width:room.width,height:room.length} : limits
    let distance=rayRect(camera.pos,dx,dy,bounds)?.[1] ?? 0
    if (!sightline && bath) distance=Math.min(distance,rayRect(camera.pos,dx,dy,bath)?.[0] ?? Infinity)
    for(const obstacle of obstacles) {
      const feet=camera.base??0
      if(sightline ? obstacle.transparent || obstacle.top<camera.eye || obstacle.floor>camera.eye : obstacle.floor>feet+15 || obstacle.top<=feet+.01) continue
      const hit=rayRect(camera.pos,dx,dy,obstacle.rect)
      if(hit) distance=Math.min(distance,hit[0])
    }
    return distance
  }
  const clearance=Math.round(measure(0,false))
  const sight=[-.49,-.25,0,.25,.49].map(a=>measure(a,true)).sort((a,b)=>a-b)[2]
  const assessment=sight>=225 ? '视野开阔' : sight < 100 ? '近距离遮挡' : '中度遮挡'
  return { eye:camera.eye-(camera.base??0),clearance,assessment,daylight:'朝'+room.window.orientation+'窗' }
}
export function cameraFindings(room: Room) {
  const obstacles=obstaclesForRoom(room)
  const floors: FloorLevel[] = room.loft.enabled ? [1,2] : [1]
  return floors.flatMap(floor => {
    const layout = walkingFloor(room, floor)
    if (!layout.home) return []
    const name = room.loft.enabled ? '全屋整体 · '+floor+'F' : '全屋整体'
    return [{name, ...cameraMetrics(room, makeCamera(room,layout,layout.home), 0, obstacles)}]
  })
}
export function labelVisible(camera: Camera, anchor: World, id: string, obstacles: Obstacle[]) {
  const dx=anchor[0]-camera.pos[0], dy=anchor[1]-camera.pos[1], dz=anchor[2]-camera.eye
  return !obstacles.some(o=>{
    if(o.id===id || o.transparent) return false
    const hit=rayRect(camera.pos,dx,dy,o.rect)
    if(!hit || hit[0]>=.985 || hit[1]<.02) return false
    const z0=camera.eye+Math.max(.02,hit[0])*dz,z1=camera.eye+Math.min(.985,hit[1])*dz
    return Math.min(z0,z1)<o.top && Math.max(z0,z1)>o.floor
  })
}
