import { deskFor, notchRect, rectOf, usableWall, type Item, type Rect, type Room, type Wall } from './model'
import { bathArchitecture, cooktopLayout } from './Plan'
import { center, clipPolygon, itemPoint, loftSections, wallPoint, type Point, type World } from './firstPersonGeometry'

type Face = { vertices: World[], fill: string, opacity: number, owner: string }
type Frame = (x: number,y: number,z: number) => World
type Plane = { axis: 0|1|2, at: number } | { axis: null, normal: World, at: number }
type Tree = { plane: Plane, flat: Face[], front: Tree|null, back: Tree|null } | { flat: Face[] }
const EPSILON=.00001
const world: Frame=(x,y,z)=>[x,y,z]
const tinted=new Map<string,string>()
function tint(hex: string,factor: number) {
  const key=hex+factor
  let color=tinted.get(key)
  if(!color) {
    const n=parseInt(hex.slice(1),16)
    color='#'+[n>>16,(n>>8)&255,n&255].map(c=>Math.min(255,Math.round(c*factor)).toString(16).padStart(2,'0')).join('')
    tinted.set(key,color)
  }
  return color
}
class Mesh {
  faces: Face[]=[]
  owner='architecture'
  face(points: World[],fill: string,opacity=1) { this.faces.push({vertices:points,fill,opacity,owner:this.owner}) }
  panel(frame: Frame,u: number,v: number,width: number,height: number,depth: number,fill: string,opacity=1) {
    if(width<=0 || height<=0) return
    this.face([frame(u,depth,v),frame(u+width,depth,v),frame(u+width,depth,v+height),frame(u,depth,v+height)],fill,opacity)
  }
  tile(frame: Frame,x: number,y: number,w: number,d: number,z: number,fill: string,opacity=1) {
    if(w<=0 || d<=0) return
    this.face([frame(x,y,z),frame(x+w,y,z),frame(x+w,y+d,z),frame(x,y+d,z)],fill,opacity)
  }
  box(frame: Frame,x: number,y: number,z: number,w: number,d: number,h: number,color: string) {
    if(w<=0 || d<=0 || h<=0) return
    const lo=[frame(x,y,z),frame(x+w,y,z),frame(x+w,y+d,z),frame(x,y+d,z)]
    const hi: World[]=lo.map(([a,b,c])=>[a,b,c+h*(frame(0,0,1)[2]-frame(0,0,0)[2])])
    const cx=(lo[0][0]+lo[2][0])/2,cy=(lo[0][1]+lo[2][1])/2
    for(let i=0;i<4;i++){
      const j=(i+1)%4
      const sideX=(lo[i][0]+lo[j][0])/2-cx, sideY=(lo[i][1]+lo[j][1])/2-cy
      const shade=Math.abs(sideX)>Math.abs(sideY) ? (sideX>0 ? .88 : .82) : sideY>0 ? .94 : .89
      this.face([lo[i],lo[j],hi[j],hi[i]],tint(color,shade))
    }
    this.face(lo,tint(color,.78)); this.face(hi,color)
  }
  disk(frame: Frame,x: number,y: number,z: number,rx: number,ry: number,color: string,vertical=false) {
    const vertices=Array.from({length:20},(_,i)=>{
      const a=i*2*Math.PI/20
      return vertical?frame(x+rx*Math.cos(a),y,z+ry*Math.sin(a)):frame(x+rx*Math.cos(a),y+ry*Math.sin(a),z)
    })
    this.face(vertices,color)
  }
}
// A world-space BSP splits intersecting faces once per layout. Traversing the far half before
// the near half from each eye position also sorts long walls correctly when average depth fails.
function planeOf(face: Face): Plane|null {
  for(const axis of [0,1,2] as const) {
    const at=face.vertices[0][axis]
    if(face.vertices.every(p=>Math.abs(p[axis]-at)<EPSILON)) return {axis,at}
  }
  const [a,b]=face.vertices
  for(const c of face.vertices.slice(2)){
    const x1=b[0]-a[0],y1=b[1]-a[1],z1=b[2]-a[2],x2=c[0]-a[0],y2=c[1]-a[1],z2=c[2]-a[2]
    const n: World=[y1*z2-z1*y2,z1*x2-x1*z2,x1*y2-y1*x2]
    const len=Math.hypot(...n)
    if(len>EPSILON){
      const normal: World=[n[0]/len,n[1]/len,n[2]/len]
      const plane: Plane={axis:null,normal,at:normal[0]*a[0]+normal[1]*a[1]+normal[2]*a[2]}
      if(face.vertices.every(vertex=>Math.abs(side(plane,vertex))<=EPSILON)) return plane
    }
  }
  return null
}
function side(p: Plane,v: World) {
  return (p.axis===null?p.normal[0]*v[0]+p.normal[1]*v[1]+p.normal[2]*v[2]:v[p.axis])-p.at
}
export function buildTree(faces: Face[]): Tree|null {
  if(!faces.length) return null
  const samples=Array.from({length:Math.min(16,faces.length)},(_,i)=>faces[Math.floor((i+.5)*faces.length/Math.min(16,faces.length))])
  let best: Plane|null=null,bestCost=Infinity
  const tested=new Set<string>()
  for(const f of [...samples,faces[0]]) {
    const p=planeOf(f)
    if(!p || tested.has(p.axis+'-'+p.at)) continue
    tested.add(p.axis+'-'+p.at)
    let front=0,back=0,cuts=0
    for(const s of samples){
      const a=s.vertices.some(v=>side(p,v)>EPSILON), b=s.vertices.some(v=>side(p,v)<-EPSILON)
      if(a)front++; if(b)back++; if(a&&b)cuts++
    }
    const cost=Math.max(front,back)+cuts*1.4+(p.axis===null?2:0)
    if(cost<bestCost){best=p;bestCost=cost}
  }
  if(!best){const f=faces.find(f=>!!planeOf(f)); if(f) best=planeOf(f)}
  if(!best) return {flat:faces}
  const plane=best,front: Face[]=[],back: Face[]=[],flat: Face[]=[]
  const dist=(v: World)=>side(plane,v)
  for(const f of faces) {
    const hasFront=f.vertices.some(v=>dist(v)>EPSILON),hasBack=f.vertices.some(v=>dist(v)<-EPSILON)
    if(hasFront&&hasBack){
      front.push({...f,vertices:clipPolygon(f.vertices,dist)})
      back.push({...f,vertices:clipPolygon(f.vertices,v=>-dist(v))})
    } else if(hasFront) front.push(f)
    else if(hasBack) back.push(f)
    else flat.push(f)
  }
  return {plane,flat,front:buildTree(front),back:buildTree(back)}
}
export function orderedFaces(tree: Tree|null,eye: World) {
  const result: Face[]=[]
  function visit(node: Tree|null) {
    if(!node) return
    if(!('plane' in node)){result.push(...node.flat);return}
    const above=side(node.plane,eye)>0
    visit(above?node.back:node.front)
    result.push(...node.flat)
    visit(above?node.front:node.back)
  }
  visit(tree);return result
}

const wallFrame=(r: Room,wall: Wall): Frame=>(u,d,z)=>[...wallPoint(r,wall,u,d),z]
const wallSize=(r: Room,wall: Wall)=>wall==='top'||wall==='bottom'?r.width:r.length
export type FloorFilter = 'all' | 1 | 2
interface SceneOptions {
  cutWalls?: Wall[]
  floorFilter?: FloorFilter
  grid?: boolean
}

function windowBay(m: Mesh,f: Frame,u: number,w: number,bottom: number,top: number,through=false) {
  if(w<8) return
  const h=top-bottom
  if (!through) {
  m.panel(f,u,bottom,w,h,1,'url(#fp-sky)')
  // Distant layers of residential towers are clipped to the glazing opening by construction.
  for(let i=0;i<8;i++){
    const bx=u+w*i/8,bw=w*.098,bh=h*[.38,.48,.34,.55,.47,.31,.44,.39][i]
    m.panel(f,bx,bottom,bw,bh,1.12,'#b2c9cb')
    m.panel(f,bx+bw*.68,bottom,bw*.32,bh,1.16,'#9eb9bd')
    for(let row=1;row<bh/7;row++) m.panel(f,bx+bw*.12,bottom+row*7,bw*.41,1.1,1.18,'#d9e3dd')
  }
  for(let i=0;i<4;i++){
    const bx=u+w*i/4,bw=w*.16,bh=h*[.19,.30,.22,.16][i]
    m.panel(f,bx,bottom,bw,bh,1.3,'#96afb0')
    m.panel(f,bx+bw*.65,bottom,bw*.35,bh,1.35,'#88a0a3')
    for(let row=1;row<bh/7;row++) m.panel(f,bx+bw*.1,bottom+row*7,bw*.45,1.1,1.4,'#cfdbd5')
  }
  m.face([f(u+w*.06,2,bottom+h*.4),f(u+w*.5,2,top),f(u+w*.60,2,top),f(u+w*.08,2,bottom+h*.26)],'#ffffff',.22)
  } else {
    m.panel(f,u,bottom,w,h,1,'#b7cbca',.055)
  }
  const post='#373d3c',light='#78807a'
  for(const a of [u,u+w/2-1.6,u+w-3.2]) {m.panel(f,a,bottom,3.2,h,3.2,post);m.panel(f,a,bottom,.65,h,3.3,light)}
  for(const b of [bottom,top-3,bottom+h*.66]) m.panel(f,u,b,w,2.8,3.6,post)
  m.box(f,u-1.6,.3,bottom-3,w+3.2,7,3.1,'#ede6d4')
}
function oakPlanks(m: Mesh, r: Rect, z: number) {
  const palette=['#e4cfaf','#e8d4b6','#e6d1b1','#eddbbd','#e7d4b8','#e2cead']
  m.tile(world,r.x,r.y,r.width,r.height,z,'#cbb89b')
  const length=112, depth=20
  for(let row=0; row*depth<r.height; row++) {
    const y=r.y+row*depth+.25, endY=Math.min(r.y+r.height,y+depth-.5)
    for(let col=-1; col*length<r.width; col++){
      const offset=(row%3)*length/3
      const x=Math.max(r.x,r.x+col*length+offset+.28),endX=Math.min(r.x+r.width,r.x+(col+1)*length+offset-.28)
      if(endX<=x || endY<=y) continue
      m.tile(world,x,y,endX-x,endY-y,z+.018,palette[(row*7+col+6)%6])
      if((row+col)%3===0 && endX-x>36) {
        const dx=endX-x,dy=endY-y
        m.face([[x+3,y+dy*.29,z+.024],[x+dx*.55,y+dy*.25,z+.024],[endX-4,y+dy*.32,z+.024],[x+dx*.54,y+dy*.28,z+.024]],'#c2a987',.45)
      }
    }
  }
}

function framedPrint(m:Mesh,f:Frame,x:number,z:number,w:number,h:number) {
  const paper='#f3e9d8'
  m.box(f,x+.8,.12,z-.7,w,1.4,h,'#a79b89')
  m.box(f,x,1,z,w,2.5,h,'#9b7659')
  m.panel(f,x+1.4,z+1.4,w-2.8,h-2.8,3.52,paper)
  const art:Frame=(a,d,b)=>f(x+a*w,3.55+d,z+b*h)
  m.panel(art,.12,.115,.76,.77,0,'#e7d6bb')
  m.disk(art,.61,.01,.68,.13,.104,'#b67752',true)
  m.face([art(.12,.02,.115),art(.12,.02,.31),art(.26,.02,.48),art(.38,.02,.54),art(.47,.02,.52),art(.66,.02,.37),art(.88,.02,.29),art(.88,.02,.115)],'#bda282')
  m.face([art(.12,.03,.115),art(.12,.03,.27),art(.29,.03,.24),art(.43,.03,.28),art(.63,.03,.43),art(.76,.03,.46),art(.88,.03,.41),art(.88,.03,.115)],'#786f5e')
}

function architecture(m: Mesh,room: Room,options: SceneOptions) {
  const {width:w,length:l}=room, notch=notchRect(room), bath=bathArchitecture(room)
  const loft=room.loft.enabled, ceiling=loft?room.loft.totalHeight:270
  const cutaway=!!options.cutWalls, upperOnly=loft&&options.floorFilter===2
  const lowerOnly=loft&&options.floorFilter===1
  const wallBase=upperOnly?room.loft.firstFloorHeight+15:0, wallTop=lowerOnly?room.loft.firstFloorHeight:ceiling
  const floorParts=notch?[{x:0,y:0,width:notch.x,height:notch.height},{x:0,y:notch.height,width:w,height:l-notch.height}]:[{x:0,y:0,width:w,height:l}]
  m.owner='floor'
  for(const r of upperOnly?[]:floorParts) {
    if(cutaway) m.box(world,r.x-2,r.y-2,-9,r.width+4,r.height+4,8.8,'#baaa94')
    oakPlanks(m,r,0)
    if(!cutaway) m.tile(world,r.x,r.y,r.width,r.height,ceiling,'#f2eee7')
    if(cutaway&&options.grid) {
      m.owner='grid'
      for(let x=r.x+50;x<r.x+r.width;x+=50) m.tile(world,x,r.y,.48,r.height,.04,'#a48d71',.52)
      for(let y=r.y+50;y<r.y+r.height;y+=50) m.tile(world,r.x,y,r.width,.48,.04,'#a48d71',.52)
      m.owner='floor'
    }
  }
  m.owner='wall'
  if(!cutaway) for (const x of [w*.27,w*.73]) for(const y of [l*.23,l*.73]) {
    m.disk(world,x,y,ceiling-.18,9,9,'#e8e3d7')
    m.disk(world,x,y,ceiling-.24,5,5,'#b6afa1')
    m.disk(world,x,y,ceiling-.36,4.2,4.2,'#fff9df')
  }
  m.owner='daylight'
  const lightFrame=wallFrame(room,room.window.wall), win=room.window
  for(let i=0;!upperOnly&&i<3;i++) {
    const u=win.offset+win.width*i/3,v=win.width*.317,cast=Math.min(w,l)*(loft?.65:.45),drift=Math.min(65,(wallSize(room,win.wall)-win.offset-win.width))
    m.face([lightFrame(u,4,.07),lightFrame(u+v,4,.07),lightFrame(u+v+drift,cast,.07),lightFrame(u+drift,cast,.07)],'#fff6da',.58)
  }
  const wallFill={top:'url(#fp-plaster-lit)',right:'url(#fp-plaster-cool)',bottom:'url(#fp-plaster-warm)',left:'url(#fp-plaster-warm)'}
  function wallPanel(f: Frame,u: number,span: number,fill: string) {
    if(cutaway) m.box(f,u,-7,wallBase,span,6.8,wallTop-wallBase,'#e3dcd1')
    m.panel(f,u,wallBase,span,wallTop-wallBase,0,fill)
    m.panel(f,u,wallBase,span,7,.18,'#b7a288')
    m.panel(f,u,wallBase+6.7,span,1.2,.25,'#dac8b0')
    m.panel(f,u,wallTop-2,span,2,.18,'#eee8dd')
  }
  m.owner='wall'
  for(const side of ['top','right','bottom','left'] as const){
    const f=wallFrame(room,side), full=wallSize(room,side)
    const start=side==='right'&&notch?notch.height:0,end=side==='top'&&notch?notch.x:full
    const cut=options.cutWalls?.includes(side)
    if(!cut) wallPanel(f,start,end-start,wallFill[side])
    else if(!upperOnly) m.box(f,start,-3,0,end-start,5,5,'#cabb9f')
    if(room.window.wall===side && !(room.balcony.enabled && room.balcony.wall===side)) {
      const ix=Math.max(start,win.offset),last=Math.min(end,win.offset+win.width)
      if(!cut || !lowerOnly) {
        m.owner='window'
        windowBay(m,f,ix,last-ix,wallBase+9,loft?wallTop-13:239,cut)
        if(!cut) {
          const brow=loft?wallTop-9:244,hem=wallBase+3
          m.box(f,ix-5,5,brow,last-ix+10,2.3,2,'#70685b')
          for(const dir of [1,-1]) for(let j=0;j<4;j++) {
            const x=dir===1?ix-4+j*2.8:last+4-j*2.8
            m.face([f(x,6,brow),f(x+dir*2.9,8.3,brow),f(x+dir*(3.4+j*.55),10.1,hem),f(x+dir*j*.55,7.2,hem)],j%2?'#f5f0e7':'#e2d9c9',.90)
          }
        }
        m.owner='wall'
      }
    }
    if(room.door.wall===side && !cut && !upperOnly) {
      m.owner='entry-door'
      const u=room.door.offset,d=room.door.width
      m.panel(f,u-2,0,d+4,210,1,'#947d60')
      m.panel(f,u,0,d,206,1.7,'#cbb48e')
      m.panel(f,u+d*.07,14,d*.86,178,2,'#bdab89')
      m.panel(f,u+d*.8,97,d*.12,2.3,2.2,'#506566')
      m.owner='wall'
    }
    if(room.balcony.enabled && room.balcony.wall===side&&!cut&&!upperOnly) {
      windowBay(m,f,start+2,end-start-4,room.balcony.enclosed?37:100,room.balcony.enclosed?242:ceiling-1)
    }
    if(loft&&!lowerOnly&&!cut&&side===room.loft.mezzanineWall) {
      const bed=room.items.find(item=>item.floor===2&&item.kind==='bed')
      if(bed) {
        const level=room.loft.firstFloorHeight+15, available=ceiling-level
        const centerX=bed.x+rectOf(bed).width/2
        const aw=Math.min(66,w*.22),ah=Math.min(83,available*.46)
        const baseZ=level+(available-ah)*.68
        m.owner='wall-art'
        framedPrint(m,f,Math.min(w-aw-4,Math.max(4,centerX-aw/2)),baseZ,aw,ah)
        m.owner='wall'
      }
    }
  }
  if(notch){
    if(!options.cutWalls?.includes('right'))wallPanel((u,d,z)=>[notch.x-d,u,z],0,notch.height,wallFill.right)
    if(!options.cutWalls?.includes('top'))wallPanel((u,d,z)=>[u,notch.height+d,z],notch.x,notch.width,wallFill.top)
  }
  if(upperOnly) return
  if(bath) {
    m.owner='bath'
    const {world:xy,reach,run,shower,toilet,vanity,door}=bath
    const f: Frame=(u,v,z)=>[...xy(u,v),z]
    m.tile(f,0,0,reach,run,.15,'#b8c9c1')
    for(let a=0;a<reach;a+=28)for(let b=0;b<run;b+=28)
      m.tile(f,a+.3,b+.3,Math.min(27.3,reach-a-.3),Math.min(27.3,run-b-.3),.19,'#cddbd3')
    const segment=(a: Point,b: Point,z: number,h: number,color: string,t=4)=>{
      m.box(world,Math.min(a[0],b[0])-t/2,Math.min(a[1],b[1])-t/2,z,Math.abs(a[0]-b[0])+t,Math.abs(a[1]-b[1])+t,h,color)
    }
    const bathHeight=cutaway?46:loft?room.loft.firstFloorHeight:ceiling
    for(const [a,b] of bath.walls) {segment(a,b,0,bathHeight,'#d7d9d4'); segment(a,b,0,8,'#a6b0aa',4.4)}
    if(!cutaway) {
      segment([door.cx,door.cy],[door.closedX,door.closedY],205,bathHeight-205,'#d7d9d4')
      segment([door.cx,door.cy],[door.closedX,door.closedY],201,4,'#575d59',6)
      for (const point of [[door.cx,door.cy],[door.closedX,door.closedY]] as Point[]) segment(point,point,0,205,'#575d59',6)
    }
    m.box(f,3,toilet.mid-toilet.length/2,0,toilet.width*.7,toilet.length,39,'#edf1e6')
    m.box(f,1,toilet.mid-toilet.length/2,39,11,toilet.length,31,'#f6f6eb')
    m.box(f,2,vanity.end-vanity.length,12,vanity.width-3,vanity.length,68,'#a6b7a5')
    m.box(f,1,vanity.end-vanity.length,80,vanity.width,vanity.length,5,'#f1efe3')
    m.panel((u,d,z)=>f(d,u,z),vanity.end-vanity.length,105,vanity.length,62,1,'#a6c3c2')
    m.tile(f,2,2,shower.width-2,shower.length-2,.3,'#a7c3bd')
    if(shower.separated){
      m.owner='shower-partition'
      const d=shower.length,w=shower.width
      m.panel(f,2,4,w-4,180,d,'#a7d1c9',.34)
      m.face([f(w*.21,d,19),f(w*.82,d,164),f(w*.71,d,164),f(w*.21,d,45)],'#efffff',.45)
      for(const x of [0,w-2])m.box(f,x,d-1,0,2,2,187,'#2e3b37')
      for(const z of [0,184])m.box(f,0,d-1,z,w,2,3,'#34413c')
      m.owner='bath'
    }
    m.disk(f,shower.width*.32,shower.length*.33,.43,2.8,2.8,'#7e8d88')
    if(bath.window) windowBay(m,(u,d,z)=>f(d,u,z),run*.12,run*.3,155,201)
  }
  if(room.balcony.enabled) {
    m.owner='balcony'
    const {wall,depth}=room.balcony, {start,end}=usableWall(room,wall), s=end-start
    const f: Frame=(u,d,z)=>[...wallPoint(room,wall,u+start,d),z]
    m.tile(f,0,0,s,depth,.21,'#d4d4bd')
    for(let a=0;a<s;a+=19) m.tile(f,a,0,1,depth,.24,'#babda9')
    for(let j=0;j<2;j++){
      const d=depth+j*2.7,w=s*.49,x=1+j*1.8
      m.panel(f,x,3,w,222,d,'#b4dadd',.15)
      m.face([f(x+w*.14,d+.18,85),f(x+w*.8,d+.18,219),f(x+w*.63,d+.18,219),f(x+w*.14,d+.18,117)],'#ffffff',.26)
      for(const post of [x,x+w-2.2]) m.box(f,post,d,0,2.2,1.8,227,'#48514d')
      m.box(f,x,d,222,w,1.8,5,'#545d57')
      m.box(f,x,d,1,w,1.8,3.3,'#626b63')
    }
    m.box(f,0,depth-.8,.4,s,6,1.6,'#a9b8af')
    m.box(f,0,depth,228,s,5,4,'#a3afa5')
    for(const a of [s*.24,s*.76]) m.box(f,a,depth*.38,224,1,1,46,'#a4aaa0')
    m.box(f,s*.2,depth*.38,224,s*.6,2,2,'#9ba99e')
  }
  if(room.kitchenette.enabled) {
    m.owner='kitchen'
    const k=room.kitchenette,f=wallFrame(room,k.wall),u=k.offset,w=k.length,d=k.depth
    m.box(f,u,1,5,w,d-1,76,'#c8b69c')
    m.box(f,u,0,81,w,d,4,'#ede7d7')
    m.panel(f,u,85,w,47,1,'#d9e1d6')
    for(let a=0;a<w;a+=18) m.panel(f,u+a,85,.55,47,1.1,'#b9cbbf')
    for(let a=96;a<132;a+=12)m.panel(f,u,a,w,.6,1.1,'#b9cbbf')
    for(let i=0;i<3;i++){
      const a=u+i*w/3
      m.panel(f,a+1,8,w/3-2,70,d+.12,i===1?'#dbdbd0':'#c4b69d')
      m.panel(f,a+w*.09,69,w*.11,1.7,d+.14,'#718374')
    }
    m.disk(f,u+w*.5,d+.23,44,Math.min(w*.13,17),17,'#e1e7de',true)
    m.disk(f,u+w*.5,d+.27,44,Math.min(w*.1,13),13,'#667e7f',true)
    m.disk(f,u+w*.5,d+.29,44,Math.min(w*.078,10),10,'#9caeaa',true)
    m.tile(f,u+w*.06,d*.2,w*.27,d*.59,85.08,'#95a7a5')
    m.tile(f,u+w*.075,d*.23,w*.24,d*.52,85.11,'#748c8c')
    m.disk(f,u+w*.195,d*.49,85.14,2.2,2.2,'#b9c7bf')
    m.box(f,u+w*.17,d*.12,85,1.6,1.6,18,'#778e89')
    m.box(f,u+w*.17,d*.12,101.4,1.7,d*.24,1.8,'#90a59c')
    const hob=cooktopLayout(w,d), left=u+hob.x
    const gas=k.stoveType==='gas'
    m.owner=k.stoveType
    m.box(f,left,hob.y,85.03,hob.width,hob.height,1.4,gas?'#b6c1b9':'#304244')
    if(gas){
      const r=hob.radius
      for(const fraction of [.26,.74]){
        const x=left+hob.width*fraction,y=hob.y+hob.height*.45
        m.disk(f,x,y,86.5,r,r,'#48534c')
        m.disk(f,x,y,86.6,r*.55,r*.55,'#9d9d84')
        for(const sign of [-1,1]){
          const offset=sign<0?-r-1:r*.51
          m.box(f,x+offset,y-1,86.55,r*.49+1,2,2.3,'#29312c')
          m.box(f,x-1,y+offset,86.55,2,r*.49+1,2.3,'#29312c')
        }
        m.box(f,x-1.4,hob.y+hob.height*.85,86.46,2.8,2.8,2.5,'#586259')
      }
    }else{
      const x=left+hob.width/2,y=hob.y+hob.height*.44,r=Math.min(hob.width,hob.height)*.32
      m.disk(f,x,y,86.45,r,r,'#b4c8bb')
      m.disk(f,x,y,86.47,r-1,r-1,'#304244')
      m.tile(f,left+hob.width*.39,hob.y+hob.height*.85,hob.width*.22,1.1,86.5,'#c8d8c9')
    }
    if(k.hasExhaust){
      m.owner='range-hood'
      m.box(f,left+hob.width*.28,1,156,hob.width*.44,17,45,'#c4d0c6')
      m.box(f,left-1,0,150,hob.width+2,32,7,'#a7b9af')
    }
  }
}
function furniture(m: Mesh,item: Item,base: number,hasMonitor: boolean) {
  m.owner='item:'+item.id
  const f: Frame=(u,d,z)=>[...itemPoint(item,u*item.width,d*item.depth),base+z*item.height]
  const box=(x: number,y: number,z: number,w: number,d: number,h: number,c: string)=>m.box(f,x,y,z,w,d,h,c)
  const front=(x: number,z: number,w: number,h: number,y: number,c: string)=>m.panel(f,x,z,w,h,y,c)
  const tile=(x: number,y: number,w: number,d: number,z: number,c: string)=>m.tile(f,x,y,w,d,z,c)
  const legs=(height: number,w: number,d: number,c: string)=>{
    for(const x of [.05,.95-w])for(const y of [.06,.94-d])box(x,y,0,w,d,height,c)
  }
  const cream='#faf6ee',linen='#e8dfd0',oak='#d4b490',wood='#a38365',sage='#a7ae9b'
  const cushion=(x: number,y: number,z: number,w: number,d: number,h: number,c: string)=>{
    const outline=[[.07,0],[.93,0],[1,.1],[1,.9],[.93,1],[.07,1],[0,.9],[0,.1]]
    const ring=(scale: number,elev: number)=>outline.map(([a,b])=>f(x+w*(.5+(a-.5)*scale),y+d*(.5+(b-.5)*scale),z+h*elev))
    const bottom=ring(.96,0),rim=ring(1,.63),cap=ring(.91,1)
    for(let i=0;i<8;i++){
      const j=(i+1)%8
      m.face([bottom[i],bottom[j],rim[j],rim[i]],tint(c,.88+(i%3)*.018))
      m.face([rim[i],rim[j],cap[j],cap[i]],tint(c,.95+(i%3)*.015))
    }
    m.face(cap,c)
  }
  switch(item.kind){
    case 'bed': {
      box(.065,.055,0,.87,.89,.19,'#a38d74')
      box(0,0,.18,1,1,.40,oak)
      box(.012,.02,.58,.977,.97,.23,cream)
      box(0,0,.18,1,.035,1.25,'#b4997a')
      front(.025,.67,.95,.70,.036,'#bfaa8f')
      cushion(.02,.024,.79,.96,.94,.08,linen)
      const n=item.width<130?1:2
      for(let i=0;i<n;i++){
        const x=.055+i*.46,w=n===1?.89:.425
        cushion(x,.06,.86,w,.19,.135,'#faf7e9')
        tile(x+w*.13,.093,w*.74,.004,.997,'#e8e2d2')
        tile(x+w*.12,.213,w*.76,.003,.997,'#e1dccd')
      }
      box(.012,.28,.86,.976,.69,.068,'#e7e5d8')
      tile(.024,.28,.952,.036,.93,'#f3f0e6')
      box(.007,.66,.84,.986,.23,.10,'#b99d81')
      for(const y of [.678,.687,.856,.865])tile(.012,y,.975,.0044,.942,'#e0cdb3')
      for(let i=0;i<15;i++)tile(.044+i*.062,.885,.027,.008,.943,'#d6c1a7')
      m.face([f(.07,.355,.93),f(.14,.47,.93),f(.11,.448,.93)],'#d1d2c4')
      m.face([f(.97,.42,.93),f(.87,.53,.93),f(.91,.51,.93)],'#ced1c4')
      break
    }
    case 'desk': {
      legs(.93,.045,.077,wood)
      box(.05,.07,.75,.9,.07,.2,wood);box(0,0,.925,1,1,.075,'#ac8265')
      for(let i=0;i<4;i++)tile(.035+i*.12,.13+i*.17,.44,.004,1.002,'#bf9a7c')
      tile(.30,.37,.46,.41,1.001,'#adb6a3')
      box(.33,.43,1.009,.33,.26,.018,'#d4d3c9')
      for(let n=0;n<4;n++)tile(.355,.447+n*.035,.28,.016,1.03,'#989c95')
      tile(.443,.615,.107,.05,1.03,'#bcbfb6')
      if(!hasMonitor) {
        m.face([f(.33,.43,1.027),f(.66,.43,1.027),f(.66,.355,1.30),f(.33,.355,1.30)],'#3d4341')
        m.face([f(.342,.427,1.045),f(.648,.427,1.045),f(.648,.36,1.285),f(.342,.36,1.285)],'#b9ceca')
        m.face([f(.342,.426,1.045),f(.648,.426,1.045),f(.648,.388,1.175),f(.532,.395,1.151),f(.451,.383,1.195),f(.342,.399,1.134)],'#829990')
        m.face([f(.342,.425,1.045),f(.648,.425,1.045),f(.648,.403,1.12),f(.583,.398,1.14),f(.49,.408,1.109),f(.43,.405,1.119),f(.342,.417,1.078)],'#627c71')
      }
      box(.68,.54,1.003,.04,.09,.022,cream)
      box(.075,.28,1.002,.15,.22,.033,cream);tile(.075,.28,.15,.22,1.036,'#ae8264')
      cylinder(m,f,.84,.22,1.0,.055,.094,.027,'#7e7567')
      box(.833,.208,1.025,.012,.023,.285,'#8b795d')
      box(.78,.208,1.302,.064,.023,.014,'#a7926d')
      cylinder(m,f,.779,.22,1.236,.063,.104,.077,'#ebe2d0')
      cylinder(m,f,.15,.145,1.0,.040,.068,.085,'#c28e72')
      for(let i=0;i<6;i++){
        const theta=i*2.38,dx=.056*Math.cos(theta),dy=.11*Math.sin(theta),h=.08+(i%3)*.048
        m.face([f(.15,.145,1.067),f(.15+dx*.56+dy*.16,.145+dy*.49-dx*.38,1.09+h*.69),
          f(.15+dx,.145+dy,1.09+h),f(.15+dx*.56-dy*.16,.145+dy*.49+dx*.38,1.09+h*.60)],['#657c65','#839377','#9ca484'][i%3])
      }
      break
    }
    case 'chair':
      box(.42,.40,.08,.16,.2,.34,'#536761')
      for(const x of [.12,.76]) {
        box(x,.18,.055,.10,.63,.052,'#6f817a')
        for(const y of [.17,.76]) box(x,y,.012,.11,.10,.077,'#435851')
      }
      box(.15,.44,.07,.7,.08,.055,'#74867c')
      cushion(.1,.1,.39,.8,.76,.11,'#839991')
      box(.22,.81,.42,.56,.07,.35,'#516761')
      cushion(.10,.74,.56,.80,.17,.42,'#748a80')
      for(let n=0;n<5;n++)front(.2,.65+n*.05,.6,.008,.91,'#61796f')
      for(const x of [.023,.893]){box(x+.03,.47,.47,.034,.077,.19,'#5b7367');box(x,.27,.64,.085,.43,.045,'#52665c')}
      break
    case 'wardrobe': {
      box(.016,.015,0,.968,.97,.045,'#a08d73')
      box(0,0,.041,1,1,.959,oak)
      for(const side of [-.001,1.001]){
        const sideFrame: Frame=(u,d,z)=>f(side+d,u,z)
        m.panel(sideFrame,.015,.060,.965,.008,0,'#a58f73')
        for(let n=0;n<9;n++){
          const u=.085+n*.101, bottom=.07+((n*17)%19)*.01
          m.panel(sideFrame,u,bottom,.006,.50+(n%4)*.067,0,side>0?'#b6a081':'#b09a7b')
        }
      }
      for(let i=0;i<2;i++){
        front(i*.5+.013,.062,.473,.915,1.002,i?'#cfb796':'#d9c1a0')
        front(i*.5+.039,.083,.008,.87,1.004,'#e4cdae')
        for(let a=0;a<6;a++){
          const u=i*.5+.063+a*.069,h=.25+((i*17+a*3)%7)*.072
          front(u,.12+(a%4)*.04,.0027,h,1.005,'#cdb594')
        }
        const x=item.catalogId.includes('hinged')?(i?.524:.46):i*.5+.446
        box(x,.998,.43,.014,.023,.14,'#7c7767')
      }
      break
    }
    case 'nightstand':
      box(.07,.08,0,.86,.84,.12,wood);box(0,0,.12,1,1,.84,oak)
      for(const z of [.20,.59]){front(.045,z,.91,.30,1.002,'#ccb391');front(.38,z+.17,.24,.018,1.005,'#887a61')}
      box(0,0,.96,1,1,.04,'#e3caab');break
    case 'sofa':
      legs(.19,.065,.08,wood);box(.02,.02,.14,.96,.95,.39,'#bfb5a5')
      for(const x of [.10,.50])cushion(x,.24,.49,.4,.70,.16,'#e3d8c5')
      cushion(.04,.02,.50,.92,.23,.50,'#d5c9b6')
      for(const x of [0,.9])cushion(x,.13,.42,.1,.84,.34,'#c7baa6')
      cushion(.12,.19,.57,.25,.18,.34,'#b38e73')
      cushion(.64,.22,.58,.21,.14,.29,'#eee5d6')
      tile(.735,.32,.13,.57,.653,'#ae9d86')
      front(.735,.35,.13,.30,.933,'#a5937d')
      break
    case 'dining': {
      cylinder(m,f,.5,.5,.03,.24,.24,.06,'#99795d')
      cylinder(m,f,.5,.5,.08,.14,.14,.85,'#a28468')
      cylinder(m,f,.5,.5,.93,.50,.50,.07,'#c5a381')
      cylinder(m,f,.48,.49,1.002,.06,.06,.12,'#ded5c5')
      cylinder(m,f,.48,.49,1.122,.035,.035,.035,'#c2b59e')
      m.face([f(.477,.49,1.155),f(.484,.49,1.155),f(.55,.49,1.42)],'#827f5e')
      m.face([f(.50,.49,1.25),f(.55,.5,1.34),f(.57,.5,1.35),f(.54,.5,1.29)],'#859176')
      break
    }
    case 'monitor':
      box(.33,.32,.015,.34,.56,.04,'#62716c');box(.46,.42,.05,.083,.12,.27,'#80918b')
      box(.008,.20,.265,.984,.19,.725,'#384945')
      front(.03,.297,.94,.663,.393,'#8cb6b3')
      m.face([f(.03,.395,.29),f(.03,.395,.47),f(.35,.395,.70),f(.59,.395,.44),f(.79,.395,.60),f(.97,.395,.42),f(.97,.395,.29)],'#74978b')
      m.face([f(.03,.397,.29),f(.03,.397,.39),f(.55,.397,.55),f(.76,.397,.44),f(.97,.397,.48),f(.97,.397,.29)],'#527768')
      m.disk(f,.75,.398,.78,.050,.073,'#e7cd94',true)
      break
    case 'fridge':
      box(.04,.05,0,.92,.9,.035,'#7f9189');box(0,0,.035,1,1,.965,'#cad4c9')
      for(const [z,h] of [[.053,.60],[.668,.31]]){
        front(.025,z,.95,h,1.001,'#d7dfd3')
        box(.08,.995,z+h-.16,.04,.032,.14,'#81958b')
      }
      break
    case 'mirror':
      box(.03,.08,.03,.94,.08,.97,wood)
      front(.075,.077,.85,.88,.161,'#b7ccca')
      m.face([f(.09,.163,.54),f(.61,.163,.94),f(.84,.163,.94),f(.09,.163,.39)],'#dae3d9')
      for(const x of [.03,.89])box(x,.1,.02,.08,.77,.04,wood)
      break
    case 'shelf':
      for(const x of [.02,.93])box(x,.03,0,.05,.94,1,'#ba9f7c')
      for(let i=0;i<5;i++)box(.015,.025,.02+i*.236,.97,.95,.026,oak)
      for(let n=0;n<8;n++){
        const x=.11+n*.084
        box(x,.13,.282,.065,.52,.14+(n%3)*.02,[sage,'#c69b7c',linen,'#829da0'][n%4])
      }
      break
  }
}

function cylinder(m: Mesh, f: Frame,x: number,y: number,z: number,rx: number,ry: number,h: number,color: string) {
  const ring=(level: number)=>Array.from({length:16},(_,i)=>{
    const theta=i*Math.PI/8
    return f(x+Math.cos(theta)*rx,y+Math.sin(theta)*ry,level)
  })
  const low=ring(z),high=ring(z+h)
  for(let i=0;i<16;i++) {
    const j=(i+1)%16
    m.face([low[i],low[j],high[j],high[i]],tint(color,.86+.09*Math.sin(i*Math.PI/8)))
  }
  m.face(high,color)
}

function loftArchitecture(m: Mesh,room: Room,filter: FloorFilter,grid: boolean) {
  const {deck,decks,stairs:{run,ascendsTo},railSpans}=loftSections(room)
  const {firstFloorHeight:under}=room.loft
  const level=under+15, forward=ascendsTo==='bottom'?1:-1
  const y0=forward===1?run.y:run.y+run.height, y1=y0+forward*run.height
  const innerX=room.loft.stairSide==='left'?run.x+run.width-2:run.x+2
  if(filter!==2) {
    m.owner='loft-stair'
    const n=Math.ceil(level/18),tread=run.height/n,rise=level/n
    for (const x of [run.x+6,run.x+run.width-9]) {
      const beam: World[]=[[x,y0,0],[x,y1,level-3],[x,y1,level-14],[x,y0,-2]]
      m.face(beam,'#55564f')
      m.face(beam.map(([a,b,c])=>[a+3,b,c]),'#6a685d')
      m.face([beam[0],beam[1],[x+3,y1,level-3],[x+3,y0,0]],'#79766b')
    }
    for(let i=0;i<n;i++) {
      const y=y0+forward*tread*(forward===1?i:i+1)
      m.box(world,run.x,y,(i+1)*rise-5,run.width,tread+.12,5,i%3?'#c5a17b':'#cfae88')
      for(const sx of [run.x+6,run.x+run.width-9])m.box(world,sx,y+tread*.4,(i+.5)*rise-4,3,4,rise*.5+2,'#555650')
      if(i%4===0 || i===n-1) m.box(world,innerX,y+tread*.5,(i+1)*rise,2.2,2.2,87-rise/2,'#434945')
    }
    m.face([[innerX,y0,85],[innerX,y1,level+85],[innerX,y1,level+88],[innerX,y0,88]],'#494a43')
  }
  if(filter===1) return
  m.owner='loft-deck'
  if(filter==='all') {
    for(const part of decks)m.tile(world,part.x,part.y,part.width,part.height,.09,'#8b775b',.12)
    const shadeSign=ascendsTo==='bottom'?-1:1, edge=ascendsTo==='bottom'?deck.y:deck.y+deck.height
    for(let i=0;i<4;i++){
      const y=edge+shadeSign*i*3
      m.tile(world,deck.x,shadeSign===1?y:y-3,deck.width,3,.09,'#857962',.087-.02*i)
    }
  }
  for(const part of decks) {
    m.box(world,part.x,part.y,under,part.width,part.height,15,'#e3d7c8')
    if(filter==='all'&&part.width>85&&part.height>85) {
      for(const fraction of [.25,.75]) {
        const lampX=part.x+part.width*fraction,lampY=part.y+part.height*.5
        m.disk(world,lampX,lampY,under-.13,7.5,7.5,'#c1b7a5')
        m.disk(world,lampX,lampY,under-.2,4.5,4.5,'#f4ecd8')
        m.disk(world,lampX,lampY,under-.25,3.6,3.6,'#fff7dc')
      }
    }
    oakPlanks(m,part,level+.02)
    if(grid) {
      for(let x=50;x<part.width;x+=50)m.tile(world,part.x+x,part.y,.5,part.height,level+.05,'#ae997c',.45)
      for(let y=50;y<part.height;y+=50)m.tile(world,part.x,part.y+y,part.width,.5,level+.05,'#ae997c',.45)
    }
  }
  const y=ascendsTo==='bottom'?deck.y+1:deck.y+deck.height-1
  m.owner='loft-railing'
  for(const [ra,rb] of railSpans) {
  const n=Math.max(1,Math.ceil((rb-ra)/90))
  for(let i=0;i<n;i++) {
    const a=ra+(rb-ra)*i/n,b=ra+(rb-ra)*(i+1)/n
    m.panel(world,a+.9,level+7,b-a-1.8,80,y,'#b8d0cf',.22)
    m.face([[a+3,y,level+20],[a+13,y,level+20],[b-6,y,level+80],[b-17,y,level+80]],'#ffffff',.23)
    m.box(world,a-1,y-1,level,2.1,2,89,'#424746')
  }
  m.box(world,rb-1,y-1,level,2.1,2,90,'#424746')
  m.box(world,ra,y-1.5,level+87,rb-ra,3,2.6,'#474943')
  m.box(world,ra,y-1,level+4,rb-ra,2.3,1.6,'#7f8277')
  }
}

export function buildScene(room: Room,options: SceneOptions={}) {
  const mesh=new Mesh()
  const filter=room.loft.enabled?options.floorFilter??'all':'all'
  architecture(mesh,room,options)
  if(room.loft.enabled) loftArchitecture(mesh,room,filter,!!options.grid)
  const labels=room.items.filter(item=>filter==='all'||item.floor===filter).map(item=>{
    const level=room.loft.enabled&&item.floor===2?room.loft.firstFloorHeight+15:0
    const desk=deskFor(item,room.items,room.loft.enabled),base=level+(desk?.height??0)
    const r=rectOf(item)
    if (item.kind==='sofa' && level===0) {
      mesh.owner='floor'
      const rug=(a:number,b:number,c:number,d:number,z:number,color:string)=>{
        let poly:World[]=[[a,b],[c,b],[c,d],[a,d]].map(([x,y])=>[...itemPoint(item,x,y),z])
        for(const plane of [(v:World)=>v[0],(v:World)=>room.width-v[0],(v:World)=>v[1],(v:World)=>room.length-v[1]])poly=clipPolygon(poly,plane)
        if(poly.length>2)mesh.face(poly,color)
      }
      rug(-5,item.depth*.34,item.width+5,item.depth+48,.078,'#e4d9c1')
      for(const line of [35,38,44])rug(-5,item.depth+line,item.width+5,item.depth+line+1,.08,'#baac91')
    }
    if(!desk) {
      mesh.owner='floor'
      const [cx,cy]=center(r)
      for(let n=0;n<3;n++){
        const extent=1.11-n*.038,rx=r.width*extent/2,ry=r.height*extent/2
        const shape=Array.from({length:16},(_,k)=>{
          const angle=k*2*Math.PI/16,cos=Math.cos(angle),sin=Math.sin(angle)
          return [cx+Math.sign(cos)*Math.abs(cos)**.45*rx,cy+2+Math.sign(sin)*Math.abs(sin)**.45*ry,level+.083+n*.008] as World
        })
        mesh.face(shape,'#706f5c',.045+n*.018)
      }
      mesh.tile(world,r.x+1,r.y+1,Math.max(1,r.width-1),Math.max(1,r.height-1),level+.11,'#817c65',.17)
    }
    const hasMonitor=item.kind==='desk'&&room.items.some(i=>i.kind==='monitor'&&deskFor(i,room.items,room.loft.enabled)?.id===item.id)
    furniture(mesh,item,base,hasMonitor)
    return {id:item.id,name:item.name,anchor:[...center(r),base+item.height+5] as World}
  })
  return {tree:buildTree(mesh.faces),labels}
}
