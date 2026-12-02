const assert = require('node:assert/strict')
const path = require('node:path')

module.exports = async function({page,b,tab,selectPreset,check,runDir}) {
  const audit = async () => {
    const issues = await page.evaluate(() => {
      const issues = []
      const width = innerWidth
      if (document.documentElement.scrollWidth !== width) issues.push('文档宽度 ' + document.documentElement.scrollWidth)
      for (const el of document.querySelectorAll('button, summary, select, input:not([type=file]), .header-summary, .preset-copy, label, .rf-level, .rf-field-input, .canvas-tools, .rf-catalog-info, .rf-lease-totals dt')) {
        if (!el.checkVisibility() || el.closest('dialog:not([open])')) continue
        const box=el.getBoundingClientRect()
        if (!box.width || !box.height) continue
        const name=el.getAttribute('aria-label') || el.textContent.trim().slice(0,40) || el.className
        if (box.x < -1 || box.right > width + 1) issues.push(name + ' 超出视口')
        if (el.scrollWidth > el.clientWidth + 1 && !el.matches('input,select')) issues.push(name + ' 内容横溢 ' + el.scrollWidth + '/' + el.clientWidth)
        if (!el.matches('button,summary,label,dt')) continue
        const tree = document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
        for(let node; node=tree.nextNode();) {
          if (!node.textContent.trim() || node.parentElement.closest('svg')) continue
          const range=document.createRange(); range.selectNodeContents(node)
          const rects=[...range.getClientRects()].filter(r=>r.width>.2 && r.height>.2)
          if(new Set(rects.map(r => Math.round(r.top))).size>1) issues.push('标签换行 '+node.textContent.trim())
          if(rects.some(r=>r.x<box.x-2 || r.right>box.right+2)) issues.push('文字越界 '+node.textContent.trim())
        }
      }
      return [...new Set(issues)]
    })
    assert.deepEqual(issues,[])
  }
  for(const [width,height] of [[1440,900],[390,844]]) {
    await page.setViewportSize({width,height})
    await selectPreset('loft35')
    await b('3D 空间').click()
    await page.evaluate(()=>scrollTo(0,0))
    await page.screenshot({path:path.join(runDir,'首页-'+width+'.png')})
    await check('三维画布 '+width+'×'+height,'网格、缩放、平移及复位',async()=>{
      const iso=page.locator('svg[data-view="iso"]'), stage=page.locator('.stage-clip')
      const viewBox=await iso.getAttribute('viewBox')
      const grid=b('显示网格')
      assert.equal(await grid.getAttribute('aria-pressed'),'false')
      await grid.click()
      assert.ok(await iso.locator('[data-surface=grid]').count()>0)
      await grid.click()
      assert.equal(await iso.locator('[data-surface=grid]').count(),0)
      await b('放大').click()
      assert.notEqual(await iso.getAttribute('viewBox'),viewBox)
      await b('缩小').click()
      assert.equal(await iso.getAttribute('viewBox'),viewBox)
      await b('平移画布').click()
      await stage.scrollIntoViewIfNeeded()
      const bounds=await stage.boundingBox(), x=bounds.x+bounds.width/2, y=bounds.y+bounds.height/2
      await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x+36,y+20,{steps:5}); await page.mouse.up()
      assert.match(await page.locator('.drawing').getAttribute('style'),/36px, 20px/)
      await b('适应画布').click()
      assert.match(await page.locator('.drawing').getAttribute('style'),/0px, 0px/)
      await b('选择家具').click()
      return '50 cm 网格实际增删，缩放改变 SVG 取景范围，平移 36 × 20 px 后复位。'
    })
    for(const id of ['area10','area20','area30','loft35','custom']) {
      await check('布局 '+width+'×'+height,id+' · 三视图与五个面板',async()=>{
        await selectPreset(id)
        for(const mode of ['2D 平面','3D 空间','第一视角']) {
          await b(mode).click()
          await audit()
          if (id === 'loft35' && mode === '2D 平面') {
            await b('2F 二层阁楼').click()
            await audit()
            await b('1F 一层').click()
          }
          if (id === 'loft35' && mode === '3D 空间') {
            for(const name of ['仅看 1F','仅看 2F','全屋双层']) { await b(name).click(); await audit() }
          }
          if(mode==='第一视角') for(const button of await page.locator('.fp-camera-strip button').all()) { await button.click(); await audit() }
        }
        for(const name of ['家具与标配','空间配置','租金预算','看房清单','避坑体检']) {
          await tab(name).click(); await audit()
        }
        return '页面宽度等于 '+width+' px。逐状态检查控件边界和标签字符行框，未见溢出或断行。'
      })
    }
    await check('布局 '+width+'×'+height,'展开态、家具浮条及导出菜单',async()=>{
      await selectPreset('loft35')
      await b('2D 平面').click()
      for (const summary of await page.locator('.left-column summary').all()) { await summary.click(); await audit() }
      await tab('家具与标配').click()
      await b('添加床头柜').click()
      await audit()
      const bar = page.getByRole('toolbar',{name:'所选家具快捷操作'})
      await b('切换家具归属',bar).click()
      assert.ok(await b('删除',bar).isDisabled())
      await b('解锁',bar).click()
      assert.ok(await b('删除',bar).isEnabled())
      await b('锁定',bar).click()
      assert.ok(await b('删除',bar).isDisabled())
      await b('切换家具归属',bar).click()
      assert.ok(await b('删除',bar).isEnabled())
      await b('导出报告').click()
      await audit()
      for (const item of await page.locator('#export-menu button').all()) await item.click({trial:true})
      await page.keyboard.press('Escape')
      await page.getByRole('toolbar').getByRole('button',{name:'删除',exact:true}).click()
      await tab('空间配置').click()
      return '模块展开、可编辑家具、浮条及四项导出菜单全部在视口内，操作文本保持单行。'
    })
  }
  await check('第一视角','普通动态设置下的逐帧转向',async()=>{
    await page.emulateMedia({reducedMotion:'no-preference'})
    await b('第一视角').click()
    const svg=page.locator('[data-view="first-person"]')
    await svg.evaluate(el=>{
      window.yawFrames=[]
      new MutationObserver(()=>window.yawFrames.push(Number(el.dataset.yaw)))
        .observe(el,{attributes:true,attributeFilter:['data-yaw']})
    })
    await b('向右转 15°').click()
    await page.waitForFunction(()=>Number(document.querySelector('[data-view="first-person"]').dataset.yaw)===15)
    const steps=await page.evaluate(()=>[...new Set(window.yawFrames)])
    assert.ok(steps.some(a=>a>0&&a<15),'至少有一帧中间角度')
    assert.deepEqual(steps,[...steps].sort((a,b)=>a-b))
    return '从 0° 到 15° 实测 '+steps.length+' 个连续递增的角度，终点准确。'
  })
}
