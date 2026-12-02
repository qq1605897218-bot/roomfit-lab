import { memo, useId, useMemo, type KeyboardEvent, type MouseEvent } from 'react'
import { type Report, type Room, type Wall } from './model'
import { PlanMiniature } from './Plan'
import { buildScene, orderedFaces, type FloorFilter } from './perspectiveScene'
import type { Point, World } from './firstPersonGeometry'

type Angle = 0 | 1 | 2 | 3
interface IsoProps {
  room: Room
  diagnostics: Report
  angle?: Angle
  floorFilter?: FloorFilter
  selectedId?: string | null
  onSelect?: (id: string | null) => void
  grid?: boolean
  zoom?: number
  centerOffset?: { x: number; y: number }
}

const cutWalls: Wall[][] = [['right','bottom'],['bottom','left'],['left','top'],['top','right']]
const offsets: Point[] = [[1,1],[-1,1],[-1,-1],[1,-1]]
const pointList=(vertices: Point[])=>vertices.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ')

function project(angle: Angle,[x,y,z]: World): Point {
  const xy: Point=angle===0?[x,y]:angle===1?[y,-x]:angle===2?[-x,-y]:[-y,x]
  return [(xy[0]-xy[1])*.866,(xy[0]+xy[1])*.43-z*.94]
}

export function Iso({room,diagnostics,angle=0,selectedId,onSelect,grid=true,zoom=1,centerOffset={x:0,y:0},floorFilter='all'}: IsoProps) {
  const id=useId().replace(/[^a-z0-9]/gi,'')
  const scene=useMemo(()=>buildScene(room,{cutWalls:cutWalls[angle],floorFilter,grid}),[room,angle,floorFilter,grid])
  const drawing=useMemo(()=>{
    const [cx,cy]=offsets[angle]
    const faces=orderedFaces(scene.tree,[cx*1e7,cy*1e7,1e7*.915])
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
    const runs: {owner:string;parts:{points:string;color:string;opacity:number}[]}[]=[]
    for(const face of faces) {
      const vertices=face.vertices.map(point=>project(angle,point))
      for(const [x,y] of vertices){
        left=Math.min(left,x); right=Math.max(right,x); top=Math.min(top,y); bottom=Math.max(bottom,y)
      }
      let run=runs.at(-1)
      if(!run||run.owner!==face.owner){run={owner:face.owner,parts:[]};runs.push(run)}
      const color=face.fill.startsWith('url(#fp-')?face.fill.replace('fp-',id+'-'):face.fill
      run.parts.push({points:pointList(vertices),color,opacity:face.opacity})
    }
    // BSP sorting can interleave a furnishing with other surfaces. Its largest
    // visible group supplies the single keyboard target for all its fragments.
    const focusRuns=new Map<string,number>()
    runs.forEach((run,index)=>{
      if(!run.owner.startsWith('item:'))return
      const other=focusRuns.get(run.owner)
      if(other===undefined||runs[other].parts.length<run.parts.length)focusRuns.set(run.owner,index)
    })
    return {runs,focusRuns,left,right,top,bottom}
  },[scene,angle,id])

  const {left,right,top,bottom}=drawing
  const width=(right-left+110)/zoom,height=(bottom-top+60)/zoom
  const items=new Map(room.items.map(item=>[item.id,item]))
  const collisionIds=new Set([...diagnostics.collisionIds,...diagnostics.doorIds])
  const choose=(event:MouseEvent<SVGSVGElement>)=>{
    const target=event.target as Element
    onSelect?.(target.closest<SVGGElement>('[data-surface-item]')?.dataset.surfaceItem??null)
  }
  const keySelect=(event:KeyboardEvent<SVGGElement>,itemId:string)=>{
    if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();onSelect?.(itemId)}
  }
  const zbase=room.loft.enabled&&floorFilter===2?room.loft.firstFloorHeight+15:0
  const wallHeight=room.loft.enabled?(floorFilter===1?room.loft.firstFloorHeight:room.loft.totalHeight):270
  const ground:World[]=[[0,0,zbase-10],[room.width,0,zbase-10],[room.width,room.length,zbase-10],[0,room.length,zbase-10]]
  const outer=ground.map(point=>project(angle,point)).reduce((best,p)=>p[0]>best[0]?p:best)
  const dimensionX=outer[0]+17, dimensionTop=outer[1]-(wallHeight-zbase+10)*.94
  return <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox={[(left+right-width)/2+10+centerOffset.x,(top+bottom-height)/2+3+centerOffset.y,width,height].join(' ')}
    role={onSelect?'group':'img'} aria-label="三维等轴房间布局图" data-view="iso" data-floor-filter={floorFilter}
    onClick={choose} style={{display:'block',userSelect:'none'}}>
    <defs>
      <linearGradient id={id+'-sky'} gradientUnits="userSpaceOnUse" x1="0" y1={top} x2="0" y2={bottom}><stop stopColor="#bdd4d9"/><stop offset=".62" stopColor="#e1e9e3"/><stop offset="1" stopColor="#f3e9d7"/></linearGradient>
      {[['lit','#f4f0e9','#eae4da'],['cool','#eeeae2','#d8d2c7'],['warm','#f5f1ea','#e1dbcf']].map(([name,a,b])=>
        <linearGradient key={name} id={id+'-plaster-'+name} gradientUnits="userSpaceOnUse" x1={left} y1={top} x2={right} y2={bottom}><stop stopColor={a}/><stop offset="1" stopColor={b}/></linearGradient>)}
      <filter id={id+'-shadow'} x="-25%" y="-25%" width="150%" height="170%"><feGaussianBlur stdDeviation="8"/></filter>
    </defs>
    {floorFilter!==2 && <polygon points={pointList(ground.map(p=>{const [x,y]=project(angle,p);return [x+3,y+7]}))}
      fill="#77684f" opacity=".23" filter={'url(#'+id+'-shadow)'} pointerEvents="none"/>}
    {drawing.runs.map((run,index)=>{
      const itemId=run.owner.startsWith('item:')?run.owner.slice(5):undefined
      const item=itemId?items.get(itemId):undefined
      const focus=!!item&&drawing.focusRuns.get(run.owner)===index
      const selected=!!item&&itemId===selectedId
      const collision=!!itemId&&collisionIds.has(itemId)
      return <g key={index} data-surface={item?'furniture':run.owner} data-surface-item={itemId} data-item-id={focus?itemId:undefined}
        data-floor={item?(room.loft.enabled?item.floor:1):undefined}
        role={focus&&onSelect?'button':undefined} tabIndex={focus&&onSelect?0:undefined}
        aria-label={focus&&item?'选择'+item.name+'，高 '+item.height+' 厘米':undefined}
        aria-pressed={focus&&onSelect?selected:undefined} onKeyDown={focus&&itemId?e=>keySelect(e,itemId):undefined}
        style={item&&onSelect?{cursor:'pointer'}:undefined}>
        {focus&&item&&<title>{item.name} · 高 {item.height} cm</title>}
        {run.parts.map(({points,color,opacity},i)=><polygon key={i} points={points} fill={color} opacity={opacity}
          stroke={opacity===1?(selected?'#98663f':collision?'#c28274':color):undefined} strokeWidth={selected?1.4:collision?.85:.38}
          strokeLinejoin="round"/>)}
      </g>
    })}
    <g pointerEvents="none" stroke="#ad9f8c" strokeWidth="1" fill="none">
      <path d={'M'+dimensionX+' '+dimensionTop+'v'+(outer[1]-dimensionTop)+'m-3.8 2.2l7.6 -4.4M'+(dimensionX-3.8)+' '+(dimensionTop+2.2)+'l7.6 -4.4'}/>
      <text transform={'translate('+(dimensionX+11)+' '+((dimensionTop+outer[1])/2)+') rotate(-90)'} stroke="none" fill="#897b6a"
        textAnchor="middle" fontSize="11" fontFamily="Inter,Arial,sans-serif" letterSpacing="1.1">{((wallHeight-zbase)/100).toFixed(2)} m</text>
    </g>
  </svg>
}

export const RoomPreview=memo(function RoomPreview({room}:{room:Room;variant?:number}) {
  return <PlanMiniature room={room}/>
})
