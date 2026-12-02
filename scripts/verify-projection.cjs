const assert = require('node:assert/strict')
const path = require('node:path')
const esbuild = require('esbuild')

module.exports = async function verifyProjection({check,runDir}) {
  const project = path.resolve(__dirname,'..')
  const bundle = path.join(runDir,'projection-fixture.cjs')
  await esbuild.build({
    stdin: {
      contents: "export * from './src/firstPersonGeometry'; export * from './src/perspectiveScene'; export { CATALOG, createPreset } from './src/model';",
      resolveDir: project, loader: 'ts',
    },
    bundle:true, platform:'node', format:'cjs', outfile:bundle,
    jsx:'automatic', define:{'process.env.NODE_ENV':'"production"'},
  })
  const { NEAR, cameraTransform, clipPolygon, cameraMetrics, obstaclesForRoom, labelVisible, buildTree,
    orderedFaces, buildScene, createPreset, CATALOG } = require(bundle)
  const camera = {pos:[0,0],eye:162,heading:0,pitch:0}
  const width=1000,height=650, projection=cameraTransform(camera,0,width,height)
  const near = projection.planes[0]
  const compare=(a,b)=>assert.ok(Math.abs(a-b)<1e-7, a+' ≠ '+b)
  const checkGeometry=(name,fn)=>check('透视几何',name,fn)
  const winding=poly=>poly.reduce((sum,[x,y],i)=>{const b=poly[(i+1)%poly.length];return sum+x*b[1]-b[0]*y},0)
  await checkGeometry('相机后方与近面内的三角形',()=>{
    assert.equal(NEAR,15)
    for(const z of [-150,-1,0,1,14.999]){
      assert.deepEqual(clipPolygon([[-1,-1,z],[1,-1,z],[0,1,z]],near),[])
    }
    return '5 个完全不可见的深度均输出零顶点，包含相机平面 z = 0。'
  })
  await checkGeometry('跨越近面的三角形 · 精确交点及绕序',()=>{
    const tri=[[-2,-1,-5],[4,-1,25],[0,3,25]]
    for(const vertices of [tri,[...tri].reverse()]){
      const clipped=clipPolygon(vertices,near)
      assert.equal(clipped.length,4)
      assert.ok(clipped.every(v=>v[2]>=15))
      const edge=clipped.filter(v=>v[2]===15).sort((a,b)=>a[0]-b[0])
      assert.equal(edge.length,2)
      compare(edge[0][0],-2/3); compare(edge[0][1],5/3)
      compare(edge[1][0],2); compare(edge[1][1],-1)
      assert.equal(Math.sign(winding(vertices)),Math.sign(winding(clipped)))
    }
    const boundary=clipPolygon([[0,0,15],[1,1,0],[2,0,30]],near)
    assert.equal(boundary.length,3)
    assert.equal(new Set(boundary.map(String)).size,3)
    return '交点为 (−2/3, 5/3, 15) 和 (2, −1, 15)，正反两种绕序均保持。边界顶点无重复。'
  })
  await checkGeometry('68° 水平视场与针孔透视尺度',()=>{
    const span=100*Math.tan(34*Math.PI/180)
    const at=(x,z)=>projection.screen([x,0,z])[0]
    compare(at(-span,100),0);compare(at(span,100),width)
    compare(at(10,100)-width/2,2*(at(10,200)-width/2))
    const turned=cameraTransform(camera,90,width,height).toCamera([100,0,162])
    compare(turned[0],0);compare(turned[2],100)
    const quarter=cameraTransform(camera,0,width,height).toCamera([0,100,162])
    assert.ok(quarter[2]<0)
    return '±34° 射线落在左右画框边缘，距离翻倍时尺寸减半。偏航 90° 后世界 +X 轴成为画面正前方。'
  })
  await checkGeometry('相机位于墙面或距离墙面小于 15 cm',()=>{
    for(const y of [0,1e-8,14.999,15,15.001,100]){
      const p=cameraTransform({...camera,pos:[0,y]},0,width,height)
      let poly=[[-300,0,0],[300,0,0],[300,0,270],[-300,0,270]].map(p.toCamera)
      for(const plane of p.planes)poly=clipPolygon(poly,plane)
      if(y<15){assert.equal(poly.length,0);continue}
      for(const v of poly){
        const [x,yScreen]=p.screen(v)
        assert.ok(Number.isFinite(x)&&x>=-1e-7&&x<=width+1e-7)
        assert.ok(Number.isFinite(yScreen)&&yScreen>=-1e-7&&yScreen<=height+1e-7)
      }
      assert.ok(poly.length>=3)
    }
    return '墙面距离 0、10⁻⁸、14.999、15、15.001、100 cm，投影均消隐或落在可见边界内。'
  })
  await checkGeometry('相交表面的空间分割与远近排序',()=>{
    const face=(owner,vertices)=>({owner,vertices,fill:'#ffffff',opacity:1})
    const wall=face('wall',[[-40,20,0],[40,20,0],[40,20,40],[-40,20,40]])
    const divider=face('partition',[[0,0,0],[0,40,0],[0,40,40],[0,0,40]])
    const tree=buildTree([wall,divider])
    const a=orderedFaces(tree,[-10,0,15]), b=orderedFaces(tree,[10,50,15])
    assert.equal(a.length,3)
    assert.equal(a[0].owner,a[2].owner);assert.notEqual(a[0].owner,a[1].owner)
    assert.deepEqual(a,[...b].reverse())
    return '两张交叉墙面分成三个有序面片。眼睛移至相反半空间，绘制顺序完全反转。'
  })
  await checkGeometry('实测前方净距与透明阳台玻璃的区别',()=>{
    const room=createPreset('custom')
    room.balcony={enabled:true,wall:'top',depth:95,enclosed:true}
    const camera={pos:[80,160],eye:162,pitch:0,heading:0}
    const glass=obstaclesForRoom(room)
    const solid=glass.map(o=>({...o,transparent:false}))
    const clear=cameraMetrics(room,camera,0,glass,'entry')
    const blocked=cameraMetrics(room,camera,0,solid,'entry')
    assert.equal(clear.clearance,64); assert.equal(blocked.clearance,64)
    assert.equal(clear.assessment,'中度遮挡'); assert.equal(blocked.assessment,'进门压迫感强')
    assert.equal(labelVisible(camera,[80,20,162],'behind',glass),true)
    assert.equal(labelVisible(camera,[80,20,162],'behind',solid),false)
    assert.equal(cameraMetrics(room,{...camera,pos:[260,160]},0,glass,'entry').clearance,160)
    return '遇到玻璃时净距 64 cm，通过开启半扇时 160 cm。玻璃透过视线和标注，等高实墙阻断。'
  })
  await checkGeometry('全部家具目录的实体、尺寸与面着色',()=>{
    const room=createPreset('custom')
    for(const product of CATALOG){
      const item={...product,id:'verify:'+product.catalogId,rotation:90,x:18,y:64,ownership:'tenant'}
      const mesh=buildScene({...room,items:[item]})
      const parts=orderedFaces(mesh.tree,[100,320,162]).filter(f=>f.owner==='item:'+item.id)
      assert.ok(parts.length>=6,product.name)
      assert.ok(new Set(parts.map(f=>f.fill)).size>=3,product.name+' 应有多面着色')
      assert.ok(parts.flatMap(f=>f.vertices).every(v=>v.every(Number.isFinite)))
    }
    return CATALOG.length+' 个目录型号均有至少六个实体面片、三种着色和有限的三维顶点。含独立显示器与开放式书架。'
  })
}
