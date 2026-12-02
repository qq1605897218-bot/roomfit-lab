const assert = require('node:assert/strict')

const delta = (actual, expected) => ((actual-expected+540)%360)-180
const close = (actual, expected, epsilon=.01) =>
  assert.ok(Math.abs(actual-expected)<=epsilon, `expected ${expected} ± ${epsilon}, observed ${actual}`)

module.exports = async function verifyRoam({page,check,b,select}) {
  const scene = page.locator('svg[data-view="first-person"]')
  const strip = page.getByRole('group',{name:'第一视角机位'})
  const slider = page.locator('#fp-yaw-slider')
  const cam = () => scene.evaluate(el => {
    const d = el.dataset
    return {x:+d.camX, y:+d.camY, yaw:+d.yaw, heading:+d.heading, floor:+d.cameraFloor, zoom:+d.zoom, focal:+d.focal}
  })
  const yawIs = value => page.waitForFunction(v => +document.querySelector('[data-view="first-person"]').dataset.yaw === v,value)
  const pad = direction => page.locator(`button[data-walk="${direction}"]`)
  const look = async worldHeading => {
    const state = await cam()
    const yaw = Math.round(delta(worldHeading, state.heading-state.yaw))
    // Align the camera to a plan axis before the collision tests.
    await slider.evaluate((el,value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, String(value))
      el.dispatchEvent(new Event('input',{bubbles:true}))
      el.blur()
    },yaw)
    await yawIs(yaw)
  }
  async function repeatKey(key, count) {
    for (let i=0; i<count; i++) await page.keyboard.press(key)
  }
  const projectedGeometry = () => scene.evaluate(svg => {
    const {width:w, height:h} = svg.viewBox.baseVal
    const vertices = []
    for (const poly of svg.querySelectorAll('polygon[data-surface]')) {
      for (const {x,y} of poly.points) {
        if (!Number.isFinite(x+y) || x < -.02 || y < -.02 || x > w+.02 || y > h+.02) throw Error('无效透视顶点')
        vertices.push([x-w/2,y-h/2,poly.dataset.surface,poly.getAttribute('fill')])
      }
    }
    return {w,h,vertices}
  })
  await select('area30')
  await b('第一视角').click()
  await check('全屋整体与旧机位移除', async () => {
    assert.deepEqual(await strip.getByRole('button').allTextContents(), ['全屋整体'])
    for (const name of ['推门进屋','床边视角','书桌办公','1F 推门仰望','2F 阁楼俯瞰']) assert.equal(await b(name).count(),0)
    await b('全屋整体').click()
    assert.equal((await cam()).floor,1)
    assert.ok(await page.locator('.fp-minimap').isVisible())
    assert.ok((await page.locator('[data-hud=clearance]').innerText()).includes('cm'))
    return '30㎡ 平层仅显示全屋整体，五个旧机位均已移除。净距和朝向小地图可见。'
  })
  await check('透视焦距、按钮、滚轮及 3.0× 真实投影', async () => {
    const base = await cam(), before = await projectedGeometry()
    const plus = b('第一视角放大'), minus = b('第一视角缩小')
    assert.equal(base.zoom,1)
    for (let i=1; i<=6; i++) {
      await plus.click()
      close((await cam()).zoom,1+i*.25)
    }
    await minus.click()
    close((await cam()).zoom,2.25)
    await scene.hover()
    await page.mouse.wheel(0,-17)
    await page.waitForFunction(() => +document.querySelector('[data-view="first-person"]').dataset.zoom>2.25)
    const fine = (await cam()).zoom
    assert.ok(fine < 2.5)
    await page.mouse.wheel(0,-960)
    await page.waitForFunction(() => +document.querySelector('[data-view="first-person"]').dataset.zoom===3)
    const peak = await cam(), after = await projectedGeometry()
    close(peak.focal,3*base.focal)
    assert.equal(peak.x,base.x); assert.equal(peak.y,base.y)
    assert.equal(await plus.isDisabled(),true)
    // Compare actual, unclipped SVG vertices. Both screen axes must grow by the
    // same factor around the optical center, including off-center details.
    const inner = before.vertices.filter(([x,y]) => Math.abs(x) < before.w/6-1 && Math.abs(y) < before.h/6-1 && Math.abs(x*y)>4)
    const matches = new Set(inner.filter(([x,y,s,c]) => after.vertices.some(([xx,yy,ss,cc]) =>
      s===ss && c===cc && Math.abs(3*x-xx)<.05 && Math.abs(3*y-yy)<.05)).map(v=>v.slice(0,2).join(',')))
    assert.ok(matches.size>=3,'等比放大的实测顶点数 '+matches.size)
    await page.mouse.wheel(0,38)
    await page.waitForFunction(() => +document.querySelector('[data-view="first-person"]').dataset.zoom<3)
    await b('1.0×').click()
    assert.equal((await cam()).zoom,1); assert.equal(await minus.isDisabled(),true)
    return '按钮每次 0.25×，滚轮细调至 '+fine.toFixed(3)+'× 并触顶 3.0×。'+matches.size+' 个可见顶点的横纵中心距均增至三倍，回到 1.0×。'
  })
  await select('custom')
  await b('第一视角').click()
  await check('四向点按与 WASD、方向键的 25 cm 步幅', async () => {
    await b('回中').click()
    const home = await cam()
    close(home.x,160); close(home.y,250)
    await b('向右转 15°').click(); await yawIs(15)
    const marker = page.locator('.fp-map-marker')
    for (const [dir,key,arrow,forward,right] of [
      ['forward','w','ArrowUp',1,0], ['backward','s','ArrowDown',-1,0],
      ['left','a','ArrowLeft',0,-1], ['right','d','ArrowRight',0,1],
    ]) {
      for (const action of [()=>pad(dir).click(),()=>page.keyboard.press(key),()=>page.keyboard.press(arrow)]) {
        const start = await cam(), oldMarker = await marker.getAttribute('transform')
        await action()
        const end = await cam(), angle = start.heading*Math.PI/180
        close(end.x-start.x,25*(forward*Math.sin(angle)+right*Math.cos(angle)))
        close(end.y-start.y,25*(-forward*Math.cos(angle)+right*Math.sin(angle)))
        assert.notEqual(await marker.getAttribute('transform'),oldMarker)
      }
    }
    await b('回中').click()
    const reset = await cam()
    close(home.x,reset.x); close(home.y,reset.y); close(reset.yaw,0)
    return '空房中心 (160, 250) cm，旋转后分别对 4 个按钮、4 个字母键、4 个方向键验证位移向量。每步 25 cm，小地图同步，回中复位。'
  })
  await check('连续按住、释放停止及真实触屏输入', async () => {
    const btn = pad('forward')
    await btn.scrollIntoViewIfNeeded()
    const bounds = await btn.boundingBox(), x=bounds.x+bounds.width/2, y=bounds.y+bounds.height/2
    await page.mouse.move(x,y)
    const home = await cam()
    await page.mouse.down()
    await page.waitForTimeout(560)
    await page.mouse.up()
    const atRelease = await cam()
    // A move scheduled before pointerup may still be waiting for React's paint.
    // Allow that one capped animation step, then verify the position stays fixed.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const hold = await cam()
    assert.ok(Math.hypot(hold.x-atRelease.x,hold.y-atRelease.y)<=10.81)
    const walked = Math.hypot(hold.x-home.x,hold.y-home.y)
    assert.ok(walked>40, String(walked))
    await page.waitForTimeout(110)
    assert.deepEqual(await cam(),hold)
    const cdp=await page.context().newCDPSession(page)
    try {
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true})
      await b('回中').click()
      const touch = await btn.boundingBox()
      const point = {x:touch.x+touch.width/2,y:touch.y+touch.height/2}
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      const tapped = await cam()
      close(Math.hypot(tapped.x-home.x,tapped.y-home.y),25)
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]})
      await page.waitForTimeout(530)
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      const touchHold = await cam()
      assert.ok(Math.hypot(tapped.x-touchHold.x,tapped.y-touchHold.y)>40)
    } finally {
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false})
      await cdp.detach()
    }
    await b('回中').click()
    return '鼠标按住前进 '+walked.toFixed(1)+' cm，松开即停。Chromium 触点按下/抬起前进 25 cm，长按可连续行走。'
  })
  await check('双指同步行走与环顾，两种起手顺序', async () => {
    const cdp = await page.context().newCDPSession(page)
    const touch = (type,touchPoints) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    const distances = []
    try {
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3})
      for (const padFirst of [true,false]) {
        await b('回中').click()
        const btn = await pad('forward').boundingBox(), view = await scene.boundingBox()
        const foot = {id:1,x:btn.x+btn.width/2,y:btn.y+btn.height/2}
        const eye = {id:2,x:view.x+view.width*.68,y:view.y+view.height*.48}
        const turnedEye = {...eye,x:eye.x-view.width*.22}
        await touch('touchStart',[padFirst ? foot : eye])
        await touch('touchStart',padFirst ? [foot,eye] : [eye,foot])
        await page.waitForTimeout(280)
        await touch('touchMove',padFirst ? [foot,turnedEye] : [turnedEye,foot])
        const turned = await cam()
        close(turned.yaw,180*.22,.7)
        await page.waitForTimeout(200)
        const end = await cam()
        await touch('touchEnd',[])
        const dx = end.x-turned.x, dy = end.y-turned.y, distance = Math.hypot(dx,dy)
        assert.ok(distance>10,'转向后步行距离 '+distance)
        close(delta(Math.atan2(dx,-dy)*180/Math.PI, turned.heading),0,.1)
        distances.push(distance.toFixed(1))
      }
    } finally {
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false})
      await cdp.detach()
    }
    await b('回中').click()
    return '实际双触点先按方向盘、先拖画布均可转动约 39.6°，沿新朝向分别继续行走 '+distances.join('、')+' cm。'
  })
  await check('360° 端点跨越、拖动画面、滑块与输入保护', async () => {
    const start = await cam()
    await slider.press('End'); await yawIs(180)
    await slider.press('ArrowRight'); await yawIs(-179)
    await b('向左转 15°').click(); await yawIs(166)
    await b('向右转 15°').click(); await yawIs(-179)
    await slider.press('Home'); await yawIs(-180)
    await slider.press('ArrowLeft'); await yawIs(179)
    await scene.scrollIntoViewIfNeeded()
    const rect = await scene.boundingBox()
    await page.mouse.move(rect.x+rect.width*.62,rect.y+rect.height*.48)
    await page.mouse.down()
    await page.mouse.move(rect.x+rect.width*.38,rect.y+rect.height*.48,{steps:8})
    await page.mouse.up()
    const drag = await cam()
    close(delta(drag.yaw,179),43.2,1)
    await b('视角回正').click(); await yawIs(0)
    const end = await cam()
    close(end.x,start.x); close(end.y,start.y)
    await b('空间',page.locator('.mini-tabbar')).click()
    const input=page.locator('.mini-sheet input:not([type=checkbox]):not([type=range])').first()
    await input.focus(); await page.keyboard.press('a')
    await page.keyboard.press('ArrowLeft')
    await b('返回画布').click()
    assert.deepEqual(await cam(),end)
    return '滑块 ±180° 端点、1° 逐步、±15° 按钮及视口指针拖动均可过缝。打开空间表单输入时相机保持原位。'
  })
  await check('平层 22 cm 墙距与独卫、厨房碰撞', async () => {
    await b('回中').click(); await look(0)
    await page.locator('[data-view="first-person"]').click({position:{x:140,y:125}})
    await repeatKey('ArrowUp',14)
    const wall = await cam()
    close(wall.y,22); close(wall.x,160+14*25*Math.sin(wall.heading*Math.PI/180))
    await select('area20'); await b('第一视角').click(); await b('回中').click(); await look(0)
    await repeatKey('ArrowDown',30)
    const bottom = await cam(); close(bottom.y,558,.1)
    await repeatKey('ArrowLeft',22)
    const bath = await cam()
    assert.ok(bath.x>=125 && bath.x<=130,'独卫边缘 '+JSON.stringify(bath))
    await repeatKey('ArrowRight',24)
    const kitchen = await cam()
    assert.ok(kitchen.x<=280 && kitchen.x>=275,'厨房边缘 '+JSON.stringify(kitchen))
    return '上墙停在 y='+wall.y+' cm。20㎡ 底墙停在 y='+bottom.y+' cm，向左停在独卫旁 x='+bath.x+' cm，向右停在灶台旁 x='+kitchen.x+' cm。'
  })
  await check('LOFT 两层切换与夹层四边夹持', async () => {
    await select('loft35'); await b('第一视角').click()
    assert.deepEqual(await strip.getByRole('button').allTextContents(),['全屋整体','1F 一层','2F 二层阁楼'])
    await b('2F 二层阁楼').click()
    assert.equal((await cam()).floor,2)
    await look(0)
    await repeatKey('ArrowUp',26); close((await cam()).y,237)
    await repeatKey('ArrowLeft',25); close((await cam()).x,22)
    await repeatKey('ArrowRight',30); close((await cam()).x,338)
    await repeatKey('ArrowDown',29); close((await cam()).y,538)
    await b('1F 一层').click()
    assert.equal((await cam()).floor,1)
    return '35㎡ LOFT 两层都进入全屋整体。2F 四边分别停在 x=22、338 和 y=237、538 cm，始终在夹层内。'
  })
  await check('宽屏与小程序共享漫游状态', async () => {
    await pad('forward').click()
    await b('向右转 15°').click(); await yawIs(15)
    await b('第一视角放大').click()
    const initial = await cam()
    for (const shell of ['宽屏','小程序视图']) {
      await b(shell).click()
      const current=await cam()
      for (const key of ['x','y','yaw','zoom','heading','floor']) close(current[key],initial[key])
      assert.ok(await page.locator('.fp-minimap').isVisible())
    }
    return '切换至宽屏再回小程序后，楼层、位置、方向、小地图和 '+initial.zoom+'× 焦距均一致。'
  })
}
