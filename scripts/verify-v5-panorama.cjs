const assert = require('node:assert/strict')
const path = require('node:path')
const { createHash } = require('node:crypto')
const circularDelta = (a,b) => ((b-a+540)%360)-180

module.exports = async function verifyPanorama({page, b, nav, sheet, select, room, check, runDir}) {
  const scene = page.locator('svg[data-view=first-person]'), strip=page.getByRole('group',{name:'第一视角机位'})
  const range = page.getByRole('slider',{name:'360° 环顾'}), frame=page.locator('.fp-frame')
  const yaw = async () => Number(await scene.getAttribute('data-yaw'))
  const waitYaw = expected => page.waitForFunction(n=>Math.abs(Number(document.querySelector('svg[data-view=first-person]')?.dataset.yaw)-n)<.05,expected)
  const geometry = async () => {
    const result = await scene.evaluate(svg=>{
      const {width,height}=svg.viewBox.baseVal, surfaces=new Set()
      let vertices=0, maxOverflow=0, polys=0
      for(const face of svg.querySelectorAll('polygon[data-surface]')) {
        const points=face.getAttribute('points').trim().split(/\s+/)
        if(points.length<3) throw Error('不足三个顶点')
        polys++; surfaces.add(face.dataset.surface)
        for(const pair of points) {
          const [x,y]=pair.split(',').map(Number)
          if(!Number.isFinite(x)||!Number.isFinite(y)) throw Error('顶点异常 '+pair)
          maxOverflow=Math.max(maxOverflow,-x,-y,x-width,y-height); vertices++
        }
      }
      return {vertices,polys,maxOverflow,surfaces:[...surfaces]}
    })
    assert.ok(result.polys>0 && result.maxOverflow<.03,JSON.stringify(result))
    return result
  }
  async function startTrace() {
    await scene.evaluate(svg=>{
      window.yawTrace=[Number(svg.dataset.yaw)]
      window.yawObserver?.disconnect()
      window.yawObserver = new MutationObserver(()=>window.yawTrace.push(Number(svg.dataset.yaw)))
      window.yawObserver.observe(svg,{attributes:true,attributeFilter:['data-yaw']})
    })
  }
  const trace = () => page.evaluate(()=>{window.yawObserver.disconnect();return window.yawTrace})
  const right=b('向右转 15°'), left=b('向左转 15°')
  await b('第一视角').click()
  await check('机位','复式入口、全屋整体、阁楼及实际床桌',async () => {
    const labels=await strip.getByRole('button').allInnerTexts()
    assert.equal(labels.length,5)
    for(const [name,camera,floor] of [[/1F.*推门/,'entry','1'],['全屋整体','overview','1'],[/2F.*阁楼俯瞰/,'loft','2'],['床边视角','bed','2'],['书桌办公','desk','2']]) {
      const btn=b(name,strip)
      await btn.click()
      assert.equal(await btn.getAttribute('aria-pressed'),'true')
      assert.equal(await scene.getAttribute('data-camera'),camera)
      assert.equal(await scene.getAttribute('data-camera-floor'),floor)
      await geometry()
    }
    return labels.join('、')+' 共五个真实机位，核对各自在 1F 或 2F。'
  })
  await check('全景','近墙回望时四角保持覆盖',async () => {
    await b(/1F.*推门/,strip).click()
    await range.press('Home')
    for(let i=0;i<30;i++) await range.press('ArrowRight')
    await waitYaw(-150)
    const coverage=await scene.evaluate(svg=>{
      const {width,height}=svg.viewBox.baseVal, faces=[...svg.querySelectorAll('polygon[data-surface]')]
      return [[2,2],[width-2,2],[2,height-2],[width-2,height-2],[width/2,height/2]].map(([x,y])=>
        faces.filter(p=>p.isPointInFill(new DOMPoint(x,y))).map(p=>p.dataset.surface))
    })
    assert.ok(coverage.every(list=>list.length>0),JSON.stringify(coverage))
    return '在复式一层入口转至 −150°，检查四个近角点及中心点，每点均处于透视面片内。'
  })
  await select('area30'); await b('全屋整体',strip).click()
  await check('全景','滑块端点、逐度输入和 162 cm 全屋机位',async () => {
    assert.equal(await range.getAttribute('min'),'-180')
    assert.equal(await range.getAttribute('max'),'180')
    assert.equal(Number(await range.getAttribute('step')),1)
    assert.ok((await page.locator('.fp-hud').innerText()).includes('162'))
    await range.press('Home'); await waitYaw(-180)
    const shapeHash=async()=>createHash('sha256').update(await scene.locator('polygon').evaluateAll(els=>els.map(e=>e.getAttribute('points')).join('/'))).digest('hex')
    const rear=await shapeHash()
    await range.press('End'); await waitYaw(180)
    assert.equal(await shapeHash(),rear)
    await range.press('ArrowLeft'); await waitYaw(179)
    await range.press('ArrowRight'); await waitYaw(180)
    await geometry()
    await frame.screenshot({path:path.join(runDir,'180度回望.png')})
    return '−180° 和 +180° 的投影顶点列完全一致，原生方向键以 1° 步进。'
  })
  await check('全景','滑块键盘跨缝及越过滑轨端点继续拖动',async () => {
    await range.press('End'); await range.press('ArrowRight'); await waitYaw(-179)
    await range.press('Home'); await range.press('ArrowLeft'); await waitYaw(179)
    await range.press('End'); await range.press('ArrowUp'); await waitYaw(-179)
    await range.press('Home'); await range.press('ArrowDown'); await waitYaw(179)
    await range.scrollIntoViewIfNeeded()
    const box=await range.boundingBox(), y=box.y+.5*box.height
    for(const sign of [1,-1]) {
      const start=box.x+box.width*(sign===1?.92:.08), end=start+sign*box.width*.18
      await page.mouse.move(start,y); await page.mouse.down()
      const before=await yaw()
      assert.ok(sign*before>135)
      await page.mouse.move(end,y,{steps:8}); await page.mouse.up()
      const after=await yaw()
      const measured=sign*circularDelta(before,after)
      assert.ok(sign*after<0 && measured>0 && measured<180,[before,after].join(' → '))
      const degreesPerPixel=360/(box.width-16)
      assert.ok(Math.abs(measured-Math.abs(end-start)*degreesPerPixel)<=degreesPerPixel+1,'滑轨拖动偏差 '+measured)
    }
    return '四个方向键都能在端点跨缝，鼠标抓住滑块越过左右轨道端点后继续改变 yaw。'
  })
  await check('宽屏','当前机位与朝向跨外壳切换保持一致',async () => {
    await b('全屋整体',strip).click()
    await right.click(); await waitYaw(15)
    await right.click(); await waitYaw(30)
    for(const label of ['宽屏','小程序视图']) {
      await b(label).click()
      await scene.waitFor()
      assert.equal(await scene.getAttribute('data-camera'),'overview')
      await waitYaw(30)
    }
    await b('返回漫游并重置视角').click(); await waitYaw(0)
    assert.equal(await scene.getAttribute('data-camera'),'entry')
    await b('全屋整体',strip).click()
    return '全屋整体 +30° 通过宽屏、再回小程序均保留；◎ 回到入口 0°。'
  })
  await check('全景','按钮 15°，两侧跨缝动画均走短弧',async () => {
    const observations=[]
    for (const direction of [1,-1]) {
      await range.press(direction===1?'End':'Home')
      for(let i=0;i<10;i++) await range.press(direction===1?'ArrowLeft':'ArrowRight')
      await waitYaw(170*direction)
      await startTrace()
      await (direction===1?right:left).click()
      await waitYaw(-175*direction)
      const series=await trace()
      const steps=series.slice(1).map((v,i)=>circularDelta(series[i],v))
      assert.ok(steps.length>=2 && steps.every(d=>direction*d>=-.01),String(series))
      assert.ok(Math.abs(steps.reduce((a,v)=>a+v,0)-15*direction)<.2)
      observations.push(series.length+' 帧')
    }
    await b('视角回正').click(); await waitYaw(0)
    return '实测 +170° → −175° 及 −170° → +175°，各绕行 15°，观测 '+observations.join('、')+'，回正至 0°。'
  })
  await check('全景','正反两整圈及建筑、家具多边形裁切',async () => {
    await page.emulateMedia({reducedMotion:'reduce'})
    const surfaces=new Set(),rearSurfaces=new Set()
    let vertices=0,maxOverflow=0,samples=0
    for (const sign of [1,-1]) {
      for(let i=1;i<=24;i++) {
        await (sign===1?right:left).click()
        const angle=await yaw()
        assert.ok(angle>=-180 && angle<=180)
        assert.ok(Math.abs(circularDelta(sign*i*15,angle))<.01,'yaw '+angle)
        const mesh=await geometry()
        for(const s of mesh.surfaces) { surfaces.add(s); if(Math.abs(angle)>=120) rearSurfaces.add(s) }
        vertices+=mesh.vertices; maxOverflow=Math.max(maxOverflow,mesh.maxOverflow); samples++
      }
    }
    for(const s of ['wall','entry-door','bath','kitchen','balcony','furniture']) assert.ok(surfaces.has(s),s+' missing from '+[...surfaces])
    assert.ok(rearSurfaces.has('entry-door') && rearSurfaces.has('furniture'),String([...rearSurfaces]))
    return samples+' 个姿态逐顶点验证 '+vertices+' 个坐标，最大画外溢出 '+maxOverflow.toFixed(3)+' px，背向扇区出现 '+[...rearSurfaces].join('、')+'。'
  })
  await check('全景','180° 入户、厨卫、家具及阳台可见面',async () => {
    await range.press('End'); await waitYaw(180)
    const rear=await geometry()
    for(const s of ['wall','entry-door','bath','kitchen','furniture']) assert.ok(rear.surfaces.includes(s),s)
    await b('床边视角',strip).click(); await range.press('End'); await waitYaw(180)
    assert.ok((await geometry()).surfaces.includes('balcony'))
    await b('全屋整体',strip).click()
    return '在 30㎡ 户型全屋机位回望确认入户门、墙面、独卫、厨台和家具，在床边机位 180° 确认阳台。'
  })
  await check('全景','水平真实拖动双向连续旋转',async () => {
    const bounds=await frame.boundingBox(), y=bounds.y+bounds.height*.5
    for(const sign of [1,-1]) {
      await b('视角回正').click(); await waitYaw(0)
      await startTrace()
      let accumulated=0, drags=0
      while(accumulated<375 && drags++<12) {
        const x=bounds.x+bounds.width*(sign===1?.85:.15), end=bounds.x+bounds.width*(sign===1?.15:.85)
        const before=await yaw()
        await page.mouse.move(x,y); await page.mouse.down()
        await page.mouse.move(end,y,{steps:12}); await page.mouse.up()
        accumulated+=sign*circularDelta(before,await yaw())
      }
      assert.ok(accumulated>=375,'拖动累计 '+accumulated)
      const series=await trace()
      assert.ok(series.some((v,i)=>i>0 && Math.abs(v-series[i-1])>300),series.join(' '))
      assert.ok(series.slice(1).every((v,i)=>sign*circularDelta(series[i],v)>=-.3))
    }
    await b('返回漫游并重置视角').click()
    if(!await scene.isVisible()) await b('第一视角').click()
    await waitYaw(0)
    assert.equal(await scene.getAttribute('data-camera'),'entry')
    return '使用真实鼠标按下、移动、释放，两方向各累计超过 375°，跨 ±180° 仍单向连续，◎ 恢复入口与 0°。'
  })
  await check('机位','自定义空房、添加及删除唯一床桌实时联动',async () => {
    await select('custom')
    assert.equal((await room()).items.length,0)
    assert.deepEqual(await strip.getByRole('button').allInnerTexts(),['推门进屋','全屋整体'])
    assert.equal(await b('床边视角',strip).count(),0); assert.equal(await b('书桌办公',strip).count(),0)
    assert.equal(await scene.getAttribute('data-camera'),'entry')
    await frame.screenshot({path:path.join(runDir,'自定义空房.png')})
    for(const [name,cam,add] of [['床边视角','bed','添加1.2m 单人床'],['书桌办公','desk','添加1.4m 宽深书桌']]) {
      await nav('家具').click(); await b(add,sheet).click()
      assert.equal((await room()).items.at(-1).kind,cam)
      await nav('漫游').click()
      await b(name,strip).click()
      assert.equal(await scene.getAttribute('data-camera'),cam)
      await right.click()
      await nav('家具').click()
      await b('删除',sheet.locator('.rf-inspector')).click()
      await nav('漫游').click()
      assert.deepEqual(await strip.getByRole('button').allInnerTexts(),['推门进屋','全屋整体'])
      assert.equal(await scene.getAttribute('data-camera'),'entry')
      await waitYaw(0)
    }
    return '空房仅有「推门进屋」「全屋整体」。添加床、桌分别立即出现对应按钮，从当前机位删除最后一件后均回到入口 0°。'
  })
  await check('机位','切换空房时舍弃原机位及复式开关联动',async () => {
    await select('loft35'); await b('床边视角',strip).click()
    await select('custom')
    assert.equal(await scene.getAttribute('data-camera'),'entry')
    await nav('空间').click(); await b('复式 LOFT',sheet).click(); await nav('漫游').click()
    assert.equal(await strip.getByRole('button').count(),3)
    await b(/2F.*阁楼俯瞰/,strip).click(); assert.equal(await scene.getAttribute('data-camera'),'loft')
    await nav('空间').click(); await b('平层',sheet).click(); await nav('漫游').click()
    assert.equal(await strip.getByRole('button').count(),2)
    assert.equal(await scene.getAttribute('data-camera'),'entry')
    return '从已有床位切换空房后回到入口。空阁楼只新增 2F 机位，撤销复式后 2F 机位消失并回到入口。'
  })
}
