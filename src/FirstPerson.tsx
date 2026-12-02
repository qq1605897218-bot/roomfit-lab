import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { Compass, Eye, Layers, RotateCcw, Ruler, Scan } from 'lucide-react'
import type { FloorLevel, Room } from './model'
import { cameraMetrics, cameraTransform, clamp, clipPolygon, labelVisible, makeCamera, normalizeYaw, obstaclesForRoom, validPosition, walk, walkingFloor, type Point, type WalkingFloor } from './firstPersonGeometry'
import { buildScene, orderedFaces } from './perspectiveScene'
import { useRoamWalking } from './useRoamWalking'
import './firstPerson.css'

const degree = (value: number) => (value > 0 ? '+' : '')+Math.round(value)+'°'
const lens = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : +value.toFixed(2))+'×'

export type FirstPersonOrientation = { floor: FloorLevel, pos: Point, yaw: number, pitch: number, zoom: number }
type Props = {
  room: Room
  active: boolean
  floor: FloorLevel
  onFloorChange: (floor: FloorLevel) => void
  orientationMemory?: RefObject<FirstPersonOrientation | null>
}
function FloorStrip({room, floor, onFloorChange, reset}: Pick<Props,'room'|'floor'|'onFloorChange'> & {reset?: () => void}) {
  return <div className="fp-camera-strip" role="group" aria-label="第一视角机位">
    <button type="button" aria-pressed="true" onClick={reset} disabled={!reset}><Scan size={15}/>全屋整体</button>
    {room.loft.enabled && <div className="fp-floors" role="group" aria-label="漫游楼层">
      {([1,2] as const).map(n => <button type="button" key={n} aria-pressed={floor === n} onClick={() => onFloorChange(n)}>
        <Layers size={13}/>{n === 1 ? '1F 一层' : '2F 二层阁楼'}
      </button>)}
    </div>}
  </div>
}
function MiniMap({room, layout, pos, heading}: {room:Room, layout:WalkingFloor, pos:Point, heading:number}) {
  const radius = Math.max(room.width,room.length)*.075
  const {footprint, fixtures, notch} = layout
  return <svg viewBox={[-8,-8,room.width+16,room.length+16].join(' ')} className="fp-minimap" role="img" aria-label="楼层小地图与当前朝向">
    <rect width={room.width} height={room.length} fill="#d7d1c5"/>
    <rect {...footprint} fill="#f9f5eb" stroke="#8c806e" strokeWidth="5"/>
    {fixtures.map((r,i) => <rect key={i} {...r} fill="#d3dbcf" stroke="#99a293" strokeWidth="3"/>)}
    {notch && <rect {...notch} fill="#aaa398"/>}
    <g className="fp-map-marker" transform={'translate('+pos.join(' ')+') rotate('+heading+')'}>
      <path d={'M0 '+(-radius*2.2)+' L'+(-radius*.92)+' '+(-radius*.18)+' L'+(radius*.92)+' '+(-radius*.18)+' Z'} fill="#225b53"/>
      <circle r={radius*.63} fill="#27675e" stroke="#fffdf5" strokeWidth={radius*.22}/>
    </g>
  </svg>
}
export function FirstPerson(props: Props) {
  const layout = useMemo(() => walkingFloor(props.room, props.floor), [props.room,props.floor])
  if (!layout.home) return <section className="fp-view" aria-label="第一视角漫游">
    <FloorStrip {...props}/><p className="fp-no-space">此层没有可站立的净空，请调整独卫或灶台尺寸。</p>
  </section>
  return <RoamFloor key={props.floor} {...props} layout={layout} home={layout.home}/>
}
function RoamFloor({room, active, floor, onFloorChange, orientationMemory, layout, home}: Props & {layout:WalkingFloor,home:Point}) {
  const saved = orientationMemory?.current
  const [storedPos,setPos] = useState<Point>(() => saved?.floor === floor ? saved.pos : home)
  const pos = validPosition(storedPos,layout) ? storedPos : home
  const [yaw,setYaw] = useState(() => saved?.floor === floor ? saved.yaw : 0)
  const [pitch,setPitch] = useState(() => saved?.floor === floor ? (saved.pitch ?? 0) : 0)
  const [fpZoom,setZoom] = useState(() => saved?.zoom ?? 1)
  const [ripples,setRipples] = useState<{id:number,x:number,y:number}[]>([])
  const [zoomFlash,setZoomFlash] = useState<{id:number,text:string}|null>(null)
  const [stepPulse,setStepPulse] = useState<{id:number,dir:string}|null>(null)
  const effectSeq = useRef(0), prevZoomRef = useRef(fpZoom)
  const frame = useRef<HTMLDivElement>(null)
  const spawnRipple = useCallback((clientX: number, clientY: number) => {
    const el = frame.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const id = ++effectSeq.current
    setRipples(prev => [...prev.slice(-4), { id, x: clientX - rect.left, y: clientY - rect.top }])
    window.setTimeout(() => setRipples(prev => prev.filter(r => r.id !== id)), 560)
  }, [])
  useEffect(() => {
    if (prevZoomRef.current === fpZoom) return
    prevZoomRef.current = fpZoom
    const id = ++effectSeq.current
    setZoomFlash({ id, text: lens(fpZoom) })
    const timer = window.setTimeout(() => setZoomFlash(cur => (cur?.id === id ? null : cur)), 560)
    return () => window.clearTimeout(timer)
  }, [fpZoom])
  const motion = useRef(0), currentYaw = useRef(yaw), targetYaw = useRef(yaw)
  const pitchMotion = useRef(0), currentPitch = useRef(pitch), targetPitch = useRef(pitch)
  const drag = useRef<{id:number,x:number,y:number,yaw:number,pitch:number,width:number,height:number}|null>(null)
  const sliderDrag = useRef<{id:number,x:number,yaw:number,width:number}|null>(null)
  const [size,setSize] = useState({width:720,height:420})
  const camera = useMemo(() => makeCamera(room, layout, pos), [room,layout,pos])
  const heading = normalizeYaw(camera.heading*180/Math.PI+yaw)
  const wallBearing = {top:0,right:90,bottom:180,left:270}[room.window.wall]
  const windowBearing = {北:0,东:90,南:180,西:270}[room.window.orientation]
  const bearing = ((Math.round(heading-wallBearing+windowBearing)%360)+360)%360
  const compass = ['北','东北','东','东南','南','西南','西','西北'][Math.round(bearing/45)%8]
  const step = useCallback((forward: number, right: number) => {
    const dir = forward > 0 ? 'forward' : forward < 0 ? 'backward' : right > 0 ? 'right' : 'left'
    const pulseId = ++effectSeq.current
    setStepPulse({ id: pulseId, dir })
    window.setTimeout(() => setStepPulse(cur => (cur?.id === pulseId ? null : cur)), 340)
    setPos(previous => walk(validPosition(previous,layout) ? previous : home, layout, currentYaw.current, forward, right))
  }, [layout,home])
  const walking = useRoamWalking(active, step)
  useEffect(() => () => { cancelAnimationFrame(motion.current); cancelAnimationFrame(pitchMotion.current) }, [])
  useLayoutEffect(() => {
    if (storedPos !== pos) setPos(pos)
    if (orientationMemory) orientationMemory.current = {floor,pos,yaw,pitch,zoom:fpZoom}
  }, [storedPos,pos,orientationMemory,floor,yaw,pitch,fpZoom])
  useEffect(() => {
    const el = frame.current
    if (!el || !active) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientHeight : 1
      setZoom(value => clamp(value*Math.exp(-event.deltaY*scale*.0017),1,3))
    }
    el.addEventListener('wheel',wheel,{passive:false})
    return () => el.removeEventListener('wheel',wheel)
  }, [active])
  useLayoutEffect(()=>{
    const el=frame.current
    if(!el)return
    const resize=()=>{
      const width=Math.round(el.clientWidth),height=Math.round(el.clientHeight)
      if(width>0&&height>0)setSize(s=>s.width===width&&s.height===height?s:{width,height})
    }
    resize()
    const observer=new ResizeObserver(resize)
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  const scene=useMemo(()=>buildScene(room),[room])
  const obstacles=useMemo(()=>obstaclesForRoom(room),[room])
  const faces=useMemo(()=>orderedFaces(scene.tree,[...camera.pos,camera.eye]),[scene,camera])
  const projection=useMemo(()=>cameraTransform(camera,yaw,size.width,size.height,fpZoom,pitch),[camera,yaw,size,fpZoom,pitch])
  const polygons=useMemo(()=>{
    const {toCamera,planes,screen}=projection
    return faces.flatMap((face,i)=>{
      let polygon=face.vertices.map(toCamera)
      for(const plane of planes){
        if(!polygon.some(p=>plane(p)<0))continue
        polygon=clipPolygon(polygon,plane)
        if(polygon.length<3)return []
      }
      const points=polygon.map(p=>screen(p).map(n=>Number(n.toFixed(2))).join(',')).join(' ')
      const furniture=face.owner.startsWith('item:')
      return [<polygon key={i} points={points} data-surface={furniture?'furniture':face.owner} data-item-id={furniture?face.owner.slice(5):undefined}
        fill={face.fill} opacity={face.opacity} stroke={face.opacity===1?face.fill:undefined} strokeWidth=".35" strokeLinejoin="round"/>]
    })
  },[faces,projection])
  const labels=useMemo(()=>{
    const visible=scene.labels.map(label=>({...label,point:projection.toCamera(label.anchor)}))
      .filter(l=>l.point[2]>35&&projection.planes.every(fn=>fn(l.point)>=0)&&labelVisible(camera,l.anchor,l.id,obstacles))
      .sort((a,b)=>a.point[2]-b.point[2])
    const placed: {x:number,y:number,w:number,h:number}[]=[]
    return visible.flatMap(l=>{
      const [x,y]=projection.screen(l.point)
      const w=Math.min(size.width-16,Math.max(55,Array.from(l.name).reduce((sum,ch)=>sum+(ch.charCodeAt(0)>255?11:6.5),17)))
      const left=clamp(x-w*.5,8,size.width-w-8), top=clamp(y-29,16,size.height-40)
      if(placed.some(r=>left<r.x+r.w+5&&left+w+5>r.x&&top<r.y+r.h+5&&top+23>r.y-5))return []
      placed.push({x:left,y:top,w,h:23})
      return [<g key={l.id} className="fp-room-label" aria-label={l.name} pointerEvents="none">
        <path d={`M${x},${y} L${left+w/2},${top+20}`} stroke="#647d75" strokeWidth=".8"/>
        <circle cx={x} cy={y} r="2" fill="#52766a" stroke="#fffdf5" strokeWidth=".9"/>
        <rect x={left} y={top} width={w} height="20" rx="4" fill="#fffdf5" fillOpacity=".91" stroke="#9bab9d" strokeWidth=".6"/>
        <text x={left+w/2} y={top+13.6} textAnchor="middle" fill="#344f47" fontSize="10.5" fontWeight="600">{l.name}</text>
      </g>]
    })
  },[camera,scene,projection,obstacles,size])
  const metrics=cameraMetrics(room,camera,yaw,obstacles)
  const turn=(degrees: number,animate=false)=>{
    cancelAnimationFrame(motion.current)
    const target=normalizeYaw(Math.round(degrees*10)/10)
    targetYaw.current=target
    const display=(angle:number)=>{
      currentYaw.current=angle
      setYaw(angle)
    }
    if(!animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches) {display(target);return}
    const start=performance.now(), origin=currentYaw.current
    const delta=normalizeYaw(target-origin)
    const step=(time:number)=>{
      const t=Math.min(1,(time-start)/180), position=origin+delta*(1-(1-t)**3)
      display(t===1 ? target : normalizeYaw(Math.round(position*10)/10))
      if(t<1)motion.current=requestAnimationFrame(step)
    }
    motion.current=requestAnimationFrame(step)
  }
  const tilt=(degrees: number,animate=false)=>{
    cancelAnimationFrame(pitchMotion.current)
    const target=clamp(Math.round(degrees*10)/10,-75,75)
    targetPitch.current=target
    const display=(angle:number)=>{
      currentPitch.current=angle
      setPitch(angle)
    }
    if(!animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches) {display(target);return}
    const startTime=performance.now(), origin=currentPitch.current, delta=target-origin
    const tick=(time:number)=>{
      const t=Math.min(1,(time-startTime)/180), position=origin+delta*(1-(1-t)**3)
      display(t===1 ? target : Math.round(position*10)/10)
      if(t<1)pitchMotion.current=requestAnimationFrame(tick)
    }
    pitchMotion.current=requestAnimationFrame(tick)
  }
  const activePointers = useRef(new Map<number, Point>())
  const pinchStart = useRef<{ dist: number; zoom: number } | null>(null)
  const start=(event: PointerEvent<SVGSVGElement>)=>{
    if(event.button!==0)return
    event.currentTarget.setPointerCapture(event.pointerId)
    activePointers.current.set(event.pointerId, [event.clientX, event.clientY])
    if (activePointers.current.size === 2) {
      drag.current = null
      const [a, b] = [...activePointers.current.values()]
      pinchStart.current = { dist: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), zoom: fpZoom }
      return
    }
    if(drag.current)return
    spawnRipple(event.clientX, event.clientY)
    turn(currentYaw.current)
    tilt(currentPitch.current)
    const rect = event.currentTarget.getBoundingClientRect()
    drag.current={id:event.pointerId,x:event.clientX,y:event.clientY,yaw:currentYaw.current,pitch:currentPitch.current,width:rect.width,height:rect.height}
  }
  const move=(event: PointerEvent<SVGSVGElement>)=>{
    if (activePointers.current.has(event.pointerId)) {
      activePointers.current.set(event.pointerId, [event.clientX, event.clientY])
    }
    if (activePointers.current.size === 2 && pinchStart.current) {
      const [a, b] = [...activePointers.current.values()]
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1])
      setZoom(clamp(pinchStart.current.zoom * (dist / pinchStart.current.dist), 1, 3))
      return
    }
    const active=drag.current
    if(active&&active.id===event.pointerId){
      turn(active.yaw+(active.x-event.clientX)*180/Math.max(1,active.width))
      tilt(active.pitch+(event.clientY-active.y)*110/Math.max(1,active.height))
    }
  }
  const end=(event: PointerEvent<SVGSVGElement>)=>{
    activePointers.current.delete(event.pointerId)
    if (activePointers.current.size < 2) pinchStart.current = null
    if(drag.current?.id===event.pointerId)drag.current=null
  }
  const startSlider=(event: PointerEvent<HTMLInputElement>)=>{
    if(event.button!==0||!event.isPrimary)return
    event.preventDefault()
    const input=event.currentTarget, bounds=input.getBoundingClientRect()
    const width=Math.max(1,bounds.width-16)
    const angle=Math.round(360*clamp((event.clientX-bounds.left-8)/width,0,1)-180)
    sliderDrag.current={id:event.pointerId,x:event.clientX,yaw:angle,width}
    input.focus({preventScroll:true})
    input.setPointerCapture(event.pointerId)
    turn(angle)
  }
  const moveSlider=(event: PointerEvent<HTMLInputElement>)=>{
    const active=sliderDrag.current
    if(active&&active.id===event.pointerId)turn(Math.round(active.yaw+360*(event.clientX-active.x)/active.width))
  }
  const endSlider=()=>{sliderDrag.current=null}
  const recenter = () => {
    walking.stop()
    setPos(home)
    setZoom(1)
    turn(0, true)
    tilt(0, true)
  }
  return <section className="fp-view" aria-label="第一视角漫游">
    <FloorStrip {...{room,floor,onFloorChange}} reset={recenter}/>
    <div className="fp-frame" ref={frame}>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox={'0 0 '+size.width+' '+size.height} role="img" aria-label="全屋整体 · 室内透视图"
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onDoubleClick={recenter}
        data-view="first-person" data-camera="overview" data-camera-floor={floor} data-yaw={yaw} data-pitch={pitch} data-heading={heading}
        data-cam-x={pos[0]} data-cam-y={pos[1]} data-zoom={fpZoom} data-focal={projection.focal}>
        <title>第一视角 · {room.name}</title>
        <defs><linearGradient id="fp-sky" x1="0" y1="0" x2="0" y2={size.height} gradientUnits="userSpaceOnUse">
          <stop stopColor="#bcd4dc"/><stop offset=".55" stopColor="#e1e9e3"/><stop offset="1" stopColor="#f8ebd7"/>
        </linearGradient>
          {[['lit','#f9f5ee','#efece6','#e3dcd2'],['cool','#eeeae5','#e5e0d7','#d5cec3'],['warm','#f6f0e8','#ebe2d6','#d7cbbc']].map(([name,light,mid,shade])=>
            <linearGradient key={name} id={'fp-plaster-'+name} x1="35%" y1="0%" x2="62%" y2="100%" gradientUnits="userSpaceOnUse">
              <stop stopColor={light}/><stop offset=".54" stopColor={mid}/><stop offset="1" stopColor={shade}/>
            </linearGradient>)}
          <radialGradient id="fp-lens" cx="53%" cy="43%" r="74%"><stop offset=".48" stopColor="#58594d" stopOpacity="0"/><stop offset="1" stopColor="#58594d" stopOpacity=".13"/></radialGradient>
        </defs>
        <rect width={size.width} height={size.height} fill="#e8e4d8"/>
        {polygons}<rect width={size.width} height={size.height} fill="url(#fp-lens)" pointerEvents="none"/>{labels}
      </svg>
      <div className="rf-ripple-layer" aria-hidden="true">
        {ripples.map(r => <span key={r.id} className="rf-ripple" style={{ left: r.x, top: r.y }} />)}
      </div>
      {stepPulse && <div key={stepPulse.id} className={'fp-step-pulse dir-' + stepPulse.dir} aria-hidden="true" />}
      {zoomFlash && <div key={zoomFlash.id} className="fp-zoom-flash" aria-hidden="true">{zoomFlash.text}</div>}
      <div className="fp-direction"><Compass size={13}/><span data-hud="compass">{compass} {bearing}°</span><i/> <span data-hud="pitch">俯仰 {degree(pitch)}</span><i/> <span data-hud="zoom">{lens(fpZoom)}</span></div>
      <MiniMap {...{room,layout,pos,heading}}/>
    </div>
    <div className="fp-yaw" role="group" aria-label="720° 全景环顾">
      <label htmlFor="fp-yaw-slider" className="fp-yaw-label">720° 全景</label>
      <input id="fp-yaw-slider" type="range" min="-180" max="180" step="1" value={Math.round(yaw)} onChange={e=>turn(Number(e.target.value))}
        onPointerDown={startSlider} onPointerMove={moveSlider} onPointerUp={endSlider} onPointerCancel={endSlider} onLostPointerCapture={endSlider}
        onKeyDown={e=>{
          const direction={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1}[e.key]
          if(!direction)return
          e.preventDefault()
          turn(Math.round(currentYaw.current)+direction)
        }}/>
      <output aria-label="当前水平视角">{degree(yaw)}</output>
      <button type="button" className="fp-reset" onClick={recenter}><RotateCcw size={13}/>回正</button>
    </div>
    <div className="fp-hud" aria-label="第一视角实时空间评估">
      <div><span><Eye size={13}/>站立眼高 · {metrics.daylight}</span><strong>{metrics.eye}<small> cm</small></strong></div>
      <div title="沿当前朝向测至最近落地家具、隔断或墙面的水平距离"><span><Ruler size={13}/>正前方净距</span><strong data-hud="clearance">{metrics.clearance}<small> cm</small></strong></div>
      <div title="以眼高处的多条视线评估遮挡"><span>视野通透评估</span><strong className={'fp-grade '+(metrics.assessment==='视野开阔'?'clear':'compact')} data-hud="assessment"><i/>{metrics.assessment}</strong></div>
    </div>
  </section>
}
