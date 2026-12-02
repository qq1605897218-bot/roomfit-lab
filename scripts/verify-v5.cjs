const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { spawnSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright-core')
const { PNG } = require('pngjs')

const project = path.resolve(__dirname, '..')
const qaRoot = process.env.ROOMFIT_QA_DIR || 'D:/cc/RoomFit-Lab-v5/work'
fs.mkdirSync(qaRoot, {recursive: true})
const runDir = fs.mkdtempSync(path.join(qaRoot, 'chromium-'))
const section = process.argv[2]
const rows = [], errors = [], pageErrors = [], assets = []
const sha256 = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const benchmarkFile = path.join(project, 'public/data/rent-benchmarks.json')
const dataset = JSON.parse(fs.readFileSync(benchmarkFile, 'utf8'))
let server, browser, origin, browserVersion

async function check(group, name, action) {
  try {
    const evidence = await action()
    rows.push([group, name, '通过', evidence])
    console.log('PASS', group, name, evidence)
  } catch (error) {
    rows.push([group, name, '失败', error.message])
    throw error
  }
}

async function usePage(label, viewport, action, setup) {
  const context = await browser.newContext({
    viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500,
    permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  page.on('console', e => { if (e.type() === 'error') errors.push(label + ' / ' + e.text()) })
  page.on('pageerror', e => pageErrors.push(label + ' / ' + e.message))
  try {
    if (setup) await setup(page)
    const pending = page.waitForResponse(r => new URL(r.url()).pathname === '/data/rent-benchmarks.json')
    await page.goto(origin)
    const response = await pending
    await page.locator('.mini-frame').waitFor()
    const b = (name, parent = page) => parent.getByRole('button', {name, exact: typeof name === 'string'})
    const nav = name => b(name, page.locator('.mini-tabbar'))
    const sheet = page.locator('.mini-sheet')
    const select = async id => {
      const labels = {area10:'10㎡ 单间',area20:'20㎡ 独卫',area30:'30㎡ 阳台',loft35:'35㎡ 复式',custom:'自定义'}
      await page.getByText(labels[id], {exact:true}).click()
      await page.waitForFunction(expected => JSON.parse(localStorage.getItem('roomfit-lab.workspace.v5'))?.active === expected, id)
    }
    const room = () => page.evaluate(() => {
      const ws = JSON.parse(localStorage.getItem('roomfit-lab.workspace.v5'))
      return ws.rooms[ws.active]
    })
    await action({page, b, nav, sheet, select, room, response, check, runDir, dataset})
  } catch (error) {
    await page.screenshot({path:path.join(runDir, label + '-failure.png')}).catch(()=>{})
    if (!rows.some(r => r[2] === '失败' && r[3] === error.message)) rows.push([label, '执行', '失败', error.message])
    throw error
  } finally {
    await context.close()
  }
}

const desktop = {width:1440,height:900}, mobile = {width:390,height:844}
const tabs = ['漫游', '空间', '家具', '避坑', '租金']
async function shell(viewport) {
  const label = viewport.width + '×' + viewport.height
  await usePage(label, viewport, async ({page, b, nav, select, room, sheet}) => {
    const frame = page.locator('.mini-frame'), bar = page.locator('.mini-tabbar')
    const mobileView = viewport.width < 500
    const first = await frame.boundingBox(), pinned = await bar.boundingBox()
    async function assertPinned() {
      const box = await bar.boundingBox()
      assert.ok(Math.abs(box.y - pinned.y) <= 1 && Math.abs(box.height - pinned.height) <= 1)
      assert.ok(first.y + first.height - (box.y + box.height) <= 3)
      assert.ok(await nav('漫游').evaluate(el => {
        const r = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }))
    }
    await check(label,'初始画框、标题、双层主图和底栏',async () => {
      assert.equal(await frame.getAttribute('data-shell-mode'),'miniapp')
      assert.equal(first.width, mobileView ? viewport.width : 430)
      assert.equal(first.x, (viewport.width - first.width) / 2)
      if (mobileView) assert.deepEqual([first.y, first.height],[0,viewport.height])
      else assert.ok(first.height <= 860 && first.height >= 830 && first.y > 0)
      assert.ok(await frame.getByText('RoomFit 住好房',{exact:true}).isVisible())
      const badge=await page.locator('.mini-location').evaluate(el=>{
        const text=[...el.querySelectorAll('span')].flatMap(s=>[...s.childNodes]).find(n=>
          n.nodeType===Node.TEXT_NODE && n.textContent.includes('张江'))
        if(!text) return {fits:false}
        const range=new Range(); range.selectNodeContents(text)
        const r=range.getBoundingClientRect(), button=el.getBoundingClientRect()
        return {fits:r.left>=button.left-.5 && r.right<=button.right+.5 && r.width>0,
          hit:el.contains(document.elementFromPoint(r.right-1,r.y+r.height/2))}
      })
      assert.ok(badge.fits && badge.hit,'顶栏「张江」末字须完整显示且可点击')
      assert.equal(await page.locator('svg[data-view=iso]').getAttribute('data-floor-filter'),'all')
      const hero=await page.locator('.artboard').boundingBox()
      assert.ok(hero.height >= 340 && hero.height <= 390,'画布高度 '+hero.height)
      const pills=page.locator('.mini-presets button')
      assert.deepEqual(await pills.allInnerTexts(),['10㎡ 单间','20㎡ 独卫','30㎡ 阳台','35㎡ 复式','自定义'])
      assert.equal(await pills.evaluateAll(nodes=>new Set(nodes.map(node=>node.getBoundingClientRect().top)).size),1)
      const info=await page.locator('.mini-summary').innerText()
      assert.match(info,/净起居\s*[\d.]+㎡/); assert.match(info,/\d+\s*分/); assert.match(info,/参考\s*¥[\d,]+/)
      assert.equal(await nav('漫游').getAttribute('aria-pressed'),'true')
      assert.deepEqual(await bar.getByRole('button').allInnerTexts(), tabs)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),viewport.width)
      await assertPinned()
      await page.screenshot({path:path.join(runDir,'首页-'+label+'.png')})
      return '画框 '+first.width+'×'+first.height+'，左 '+first.x+'、上 '+first.y+' px，主图高 '+hero.height+' px，五个房型同一行，底栏 y='+pinned.y+' px。'
    })
    for (const [i, name] of tabs.slice(1).entries()) {
      const quick = ['调空间','加家具','看避坑','算租金'][i]
      const title = ['空间配置','家具库','避坑体检报告',/租金/][i]
      await check(label, name+'底栏、返回画布和「'+quick+'」快捷入口',async () => {
        await nav(name).click()
        await sheet.waitFor()
        assert.ok(await sheet.locator('.mini-handle').isVisible())
        assert.ok(await sheet.getByRole('heading',{name:title,exact:typeof title==='string'}).first().isVisible())
        assert.equal(await nav(name).getAttribute('aria-pressed'),'true')
        await assertPinned()
        const rect = await sheet.boundingBox()
        assert.ok(rect.x >= first.x && rect.x+rect.width <= first.x+first.width+1)
        assert.ok(rect.y+rect.height >= pinned.y-8 && rect.y < pinned.y-60)
        await b('返回画布',sheet).click()
        assert.ok(await sheet.isHidden())
        await b(new RegExp(quick)).click()
        assert.equal(await nav(name).getAttribute('aria-pressed'),'true')
        await nav('漫游').click()
        assert.ok(await sheet.isHidden())
        await assertPinned()
        return '两条真实点击路径打开面板，关闭键及漫游均返回画布。'
      })
    }
    await check(label,'五种房型与保留画布的宽屏往返',async () => {
      for (const id of ['area10','area20','area30','custom','loft35']) { await select(id); assert.equal((await room()).presetId,id) }
      await b('2D 平面').click()
      await b(/2F.*(二层|阁楼)|^2F$/).click()
      await b('宽屏').click()
      await b('小程序视图').waitFor()
      assert.ok(await frame.isHidden())
      assert.equal(await page.locator('.drawing svg[data-floor]').getAttribute('data-floor'),'2')
      if (!mobileView) {
        const cols = await Promise.all(['.left-column','.canvas-card','.right-column'].map(s=>page.locator(s).boundingBox()))
        assert.ok(cols[0].x + cols[0].width <= cols[1].x + 1 && cols[1].x + cols[1].width <= cols[2].x + 1)
        await page.screenshot({path:path.join(runDir,'宽屏工作台.png')})
      }
      await b('小程序视图').click()
      await frame.waitFor()
      assert.equal(await page.locator('.drawing svg[data-floor]').getAttribute('data-floor'),'2')
      return '五种房型均切换成功，复式 2F 平面在往返后仍选中。'+(!mobileView?'宽屏三栏横向分离。':'')
    })
    if(mobileView) await check(label,'真实触屏横扫第一视角',async () => {
      await select('custom'); await b('第一视角').tap()
      const scene=page.locator('svg[data-view=first-person]'), viewport=await scene.boundingBox()
      const cdp=await page.context().newCDPSession(page)
      const outcomes=[]
      try {
        for(let drag=0;drag<4;drag++) {
          const y=viewport.y+.45*viewport.height
          const from=viewport.x+.83*viewport.width, to=viewport.x+.17*viewport.width
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:from,y}]})
          for(let i=1;i<=8;i++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from+(to-from)*i/8,y}]})
          await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
          outcomes.push(Number(await scene.getAttribute('data-yaw')))
        }
      } finally { await cdp.detach() }
      const total=outcomes.reduce((v,n,i)=>v+((n-(outcomes[i-1]||0)+540)%360)-180,0)
      assert.ok(total>360); assert.ok(outcomes.some((v,i)=>i>0 && v<outcomes[i-1]))
      await assertPinned()
      return 'Chrome 触屏输入四次横扫，累计 '+total.toFixed(1)+'°，跨缝后持续旋转，底栏可点。'
    })
  })
}

async function studio({page, b, nav, sheet, room, select}) {
  await check('双层画布','三维双层、1F、2F 结构与家具过滤',async () => {
    const iso = page.locator('svg[data-view=iso]')
    const options = page.getByRole('group',{name:'显示楼层'}).getByRole('button')
    assert.equal(await options.count(),3)
    const r = await room()
    for (const [i, filter] of ['all','1','2'].entries()) {
      await options.nth(i).click()
      assert.equal(await iso.getAttribute('data-floor-filter'),filter)
      const ids = await iso.locator('g[role=button][data-item-id]').evaluateAll(els=>els.map(n=>n.dataset.itemId).sort())
      assert.deepEqual(ids, r.items.filter(item=>filter==='all'||item.floor===Number(filter)).map(i=>i.id).sort())
      for (const [surface, visible] of [['loft-deck',filter!=='1'],['loft-railing',filter!=='1'],['loft-stair',filter!=='2']]) {
        assert.equal(await iso.locator('[data-surface="'+surface+'"]').count()>0,visible,surface)
      }
    }
    return '逐层核对家具 ID、楼板、楼梯与玻璃栏杆。'
  })
  await check('双层画布','二维两层、网格、净空、缩放及适应',async () => {
    await b('2D 平面').click()
    const options = page.getByRole('group',{name:'显示楼层'}).getByRole('button')
    const plan = page.locator('.drawing svg[data-floor]')
    const r = await room()
    for (const floor of [1,2]) {
      await options.nth(floor-1).click()
      assert.equal(await plan.getAttribute('data-floor'),String(floor))
      assert.equal(await plan.locator('[data-item-id]').count(),r.items.filter(i=>i.floor===floor).length)
      assert.ok(await plan.locator('[data-loft-feature="stairs"]').count()>0)
      assert.ok(await plan.locator('[data-loft-feature="'+(floor===1?'projection':'glass-rail')+'"]').count()>0)
    }
    for(const name of ['显示网格','显示活动净空区']) {
      const btn=b(name), old=await btn.getAttribute('aria-pressed')
      await btn.click(); assert.notEqual(await btn.getAttribute('aria-pressed'),old)
      await btn.click(); assert.equal(await btn.getAttribute('aria-pressed'),old)
    }
    const before = await plan.getAttribute('viewBox')
    await b('放大').click(); assert.notEqual(await plan.getAttribute('viewBox'),before)
    await b('缩小').click(); assert.equal(await plan.getAttribute('viewBox'),before)
    await b('缩小').click(); await b('适应画布').click(); assert.equal(await plan.getAttribute('viewBox'),before)
    return '跨层家具数正确，格网与净空可开关，缩放改变 viewBox，适应恢复原构图。'
  })
  await check('面板','空间尺寸、独卫、厨台、阳台，平层及复式切换',async () => {
    await select('custom'); await nav('空间').click()
    const field=sheet.getByLabel('房间宽度',{exact:true})
    await field.fill('345'); await field.press('Tab')
    assert.equal((await room()).width,345)
    for(const [name,key] of [['独立卫浴','ensuite'],['开放厨台','kitchenette'],['生活阳台','balcony']]) {
      const toggle=b(name+'开关',sheet)
      await toggle.click(); assert.equal((await room())[key].enabled,true)
      await toggle.click(); assert.equal((await room())[key].enabled,false)
    }
    await b('复式 LOFT',sheet).click(); assert.equal((await room()).loft.enabled,true)
    await b('平层',sheet).click(); assert.equal((await room()).loft.enabled,false)
    await nav('漫游').click()
    return '宽度改为 345 cm，三个设施各开关一次，复式状态往返写入方案。'
  })
  await check('画布','点击家具、浮动工具栏与属性面板',async () => {
    await nav('家具').click()
    await b('添加床头柜',sheet).click()
    const item=(await room()).items.at(-1)
    await nav('漫游').click()
    await b('2D 平面').click()
    const shape=page.locator('.drawing [data-item-id="'+item.id+'"]')
    await page.keyboard.press('Escape')
    await shape.click()
    const toolbar=page.getByRole('toolbar',{name:'所选家具快捷操作'})
    assert.ok(await toolbar.isVisible())
    await b('旋转 90°',toolbar).click()
    assert.equal((await room()).items.at(-1).rotation,90)
    await b('复制',toolbar).click()
    const copy=(await room()).items.at(-1)
    assert.notEqual(copy.id,item.id)
    await nav('家具').click()
    assert.equal(await sheet.getByLabel('家具名称',{exact:true}).inputValue(),copy.name)
    await b('删除',sheet.locator('.rf-inspector')).click()
    await nav('漫游').click()
    assert.deepEqual((await room()).items.map(i=>i.id),[item.id])
    return '实际点选平面图床头柜，浮条旋转 90°、复制，属性面板选中副本并删除。'
  })
  await check('面板','避坑报告、居住模式和现场看房',async () => {
    await nav('避坑').click()
    for (const [name, mode] of [['情侣合住','couple'],['居家办公','wfh'],['单人独居','single']]) {
      await b(name,sheet).click(); assert.equal((await room()).mode,mode)
    }
    const row = sheet.locator('[data-check]').first()
    await row.locator('button').click()
    assert.ok(await row.locator('.rf-check-detail').isVisible())
    await nav('租金').click()
    await sheet.getByRole('tab',{name:'现场看房'}).click()
    const seen=sheet.getByRole('checkbox').first()
    await seen.check()
    assert.equal((await room()).viewing.filter(v=>v.checked).length,1)
    await sheet.getByRole('tab',{name:'租金预算'}).click()
    assert.ok(await b('套用市场均价',sheet).isVisible())
    return '三种居住模式、体检详情、现场勾选及租金预算子页均有对应状态变化。'
  })
}

async function files({page,b,nav,room,select,sheet}) {
  const menu = b('更多操作')
  const download = async (name, extension, prefix='') => {
    await menu.click()
    const pending = page.waitForEvent('download')
    await b(name).click()
    const file = await pending
    assert.equal(await file.failure(),null)
    assert.ok(file.suggestedFilename().endsWith(extension))
    const location=path.join(runDir,prefix+file.suggestedFilename())
    await file.saveAs(location)
    return fs.readFileSync(location)
  }
  async function importData(data) {
    await menu.click()
    const pending=page.waitForEvent('filechooser')
    await b('导入方案').click()
    await (await pending).setFiles({name:'方案.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
  }
  await check('胶囊菜单','展开、Esc 关闭、图外关闭',async () => {
    await menu.click()
    for(const name of ['重置当前房型','导入方案',/导出高清布局图/,/下载.*(报告|清单)|Markdown/,/复制完整看房清单/,/导出 JSON/]) assert.ok(await b(name).isVisible())
    await page.keyboard.press('Escape'); assert.ok(await b('导入方案').isHidden())
    await menu.click(); await page.getByText('RoomFit 住好房',{exact:true}).click()
    assert.ok(await b('导入方案').isHidden())
    return '核对重置、导入、PNG、Markdown、复制与 JSON 六项操作。'
  })
  const pngs=[]
  for(const floor of [1,2]) await check('文件','高清 PNG · '+floor+'F',async () => {
    await b('2D 平面').click()
    await page.getByRole('group',{name:'显示楼层'}).getByRole('button').nth(floor-1).click()
    if(floor===2) await b('第一视角').click()
    const bytes=await download(/导出高清布局图/,'.png',floor+'F-')
    pngs.push(bytes)
    const img=PNG.sync.read(bytes)
    assert.deepEqual([img.width,img.height],[2160,1952])
    const colors=new Set()
    for(let y=420;y<1600;y+=13) for(let x=400;x<1750;x+=13) colors.add(img.data.readUInt32BE((img.width*y+x)*4))
    assert.ok(colors.size>60)
    if(floor===2) assert.ok(!pngs[0].equals(bytes))
    return '真实下载 '+bytes.length+' 字节，2160×1952，图内采样 '+colors.size+' 种像素颜色。'
  })
  let md, json
  await check('文件','Markdown 下载及完整清单复制',async () => {
    md=(await download(/下载.*(报告|清单)|Markdown/,'.md')).toString('utf8')
    for(const text of ['2F阁楼','全屋整体','2F 阁楼俯瞰','现场看房','租金与入住成本','避坑体检']) assert.ok(md.includes(text),text)
    await menu.click(); await b('复制完整看房清单').click()
    assert.equal((await page.evaluate(()=>navigator.clipboard.readText())).replace(/\r\n/g,'\n'),md)
    return '读回系统剪贴板，全文与下载的 '+md.split('\n').length+' 行 Markdown 一致，含双层面积、机位、租金及体检。'
  })
  await check('文件','JSON 导出、胶囊导入和刷新',async () => {
    json=JSON.parse((await download(/导出 JSON/,'.json')).toString('utf8'))
    const original=await room()
    assert.equal(json.version,5)
    assert.deepEqual(json.room,original)
    await select('custom')
    await importData(json)
    await page.waitForFunction(name=>JSON.parse(localStorage.getItem('roomfit-lab.workspace.v5')).active===name,'loft35')
    assert.deepEqual(await room(),original)
    await page.reload(); assert.deepEqual(await room(),original)
    return 'v5 JSON 全部字段（家具、楼层、设施及租金）与原方案一致，刷新后再次逐字段核对。'
  })
  await check('兼容','v4 方案导入及本地工作区迁移',async () => {
    const legacy=structuredClone(json.room)
    delete legacy.lease.monthlyRent
    legacy.lease.rent=5123
    await importData({app:'RoomFit Lab',version:4,room:legacy})
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('roomfit-lab.workspace.v5')).rooms.loft35.lease.monthlyRent===5123)
    const w4={version:4,active:'loft35',rooms:{loft35:legacy}}
    await page.evaluate(ws=>{
      localStorage.removeItem('roomfit-lab.workspace.v5')
      localStorage.setItem('roomfit-lab.workspace.v4',JSON.stringify(ws))
    },w4)
    await page.reload()
    assert.equal((await room()).lease.monthlyRent,5123)
    assert.deepEqual((await room()).items,legacy.items)
    return '将真实导出方案还原为仅有 rent 的 v4 格式，经文件导入和存储迁移均得到月租 5,123 元与原有双层家具。'
  })
  await check('胶囊菜单','重置当前房型与 ◎ 回到漫游',async () => {
    await select('custom')
    const original=await room()
    await nav('空间').click(); const w=sheet.getByLabel('房间宽度',{exact:true})
    await w.fill('360'); await w.press('Tab'); assert.equal((await room()).width,360)
    await b('返回漫游并重置视角').click()
    assert.ok(await sheet.isHidden()); assert.equal(await nav('漫游').getAttribute('aria-pressed'),'true')
    await menu.click(); await b('重置当前房型').click()
    assert.deepEqual(await room(),original)
    return '◎ 从空间面板返回漫游，重置撤销宽度修改并恢复完整自定义房型。'
  })
}

async function main() {
  let failure
  try {
    // Build the exact site about to be served, including static public assets.
    for (const cmd of ['npx.cmd tsc --noEmit','npm.cmd run build']) await check('构建',cmd,async () => {
      const nodeDir='C:\\Program Files\\nodejs'
      const env={...process.env,Path:nodeDir+';'+(process.env.Path||'')}
      const proc=spawnSync('cmd.exe',['/d','/c',cmd],{cwd:project,env,encoding:'utf8',windowsHide:true})
      assert.equal(proc.status,0,proc.stdout+'\n'+proc.stderr)
      return '退出码 0，使用 '+path.join(nodeDir,cmd.split(' ')[0])+'。'
    })
    await check('静态数据','租金 JSON 原样进入 dist/',async()=>{
      const hash=sha256(benchmarkFile)
      assert.equal(sha256(path.join(project,'dist/data/rent-benchmarks.json')),hash)
      return '源数据与构建文件逐字节一致，SHA-256 '+hash+'。更新脚本 SHA-256 '+sha256(path.join(project,'scripts/update-shanghai-rents.mjs'))+'。'
    })
    const vite=await import(pathToFileURL(path.join(project,'node_modules/vite/dist/node/index.js')).href)
    server=await vite.preview({root:project,configFile:false,logLevel:'error',build:{outDir:'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
    origin='http://127.0.0.1:'+server.httpServer.address().port
    const html=await (await fetch(origin)).text()
    for(const [,asset] of html.matchAll(/(?:src|href)="[^"]*?assets\/([^"]+\.(?:js|css))"/g)) {
      assets.push(asset+' SHA-256 '+sha256(path.join(project,'dist/assets',asset)))
    }
    assert.ok(assets.length>=2)
    browser=await chromium.launch({executablePath: process.env.ROOMFIT_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--disable-extensions','--no-first-run']})
    browserVersion=browser.version()
    const rent=require('./verify-v5-rents.cjs')
    const suites={
      desktop:()=>shell(desktop), mobile:()=>shell(mobile),
      studio:()=>usePage('studio',desktop,studio),
      pano:()=>usePage('panorama',desktop,require('./verify-v5-panorama.cjs')),
      rent:()=>usePage('rent',desktop,rent.live), feed:()=>rent.injected(usePage,desktop,dataset),
      files:()=>usePage('files',desktop,files),
    }
    if(section) assert.ok(Object.hasOwn(suites,section),'未知分组 '+section)
    for(const [name, suite] of Object.entries(suites)) if(!section||section===name) {
      try { await suite() } catch(error) { failure ||= error; console.error('FAIL',name,error.message) }
    }
    await check('运行时','浏览器控制台与页面错误',async()=>{
      assert.deepEqual(errors,[]); assert.deepEqual(pageErrors,[])
      return 'console.error = '+errors.length+'，pageerror = '+pageErrors.length+'。'
    })
  } catch(error) { failure ||= error } finally {
    try { await browser?.close() } finally {
      if(server) {
        await server.close()
        await check('服务','临时 dist 预览干净退出',async()=>{
          const connects=await fetch(origin,{signal:AbortSignal.timeout(1000)}).then(()=>true,()=>false)
          assert.equal(connects,false)
          return origin+' 已关闭，新的 HTTP 连接失败。'
        })
      }
    }
    const when=new Date().toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
    fs.writeFileSync(path.join(runDir,'results.json'),JSON.stringify({when,browserVersion,assets,rows,errors,pageErrors},null,2))
    if(!section) {
      const escape=v=>String(v??'').replaceAll('|','\\|').replace(/\s+/g,' ')
      fs.writeFileSync(path.join(project,'button_test_report.md'),[
        '# RoomFit Lab v5 交互验证报告','',
        rows.filter(r=>r[2]==='通过').length+' 项通过，'+rows.filter(r=>r[2]==='失败').length+' 项失败。','',
        '测试于 '+when+'（上海时间）。Playwright 驱动本机 Google Chrome '+browserVersion+'，通过回环地址访问本次构建的 dist/。每组使用独立浏览器存储。','',
        '复测命令为 `npm.cmd run verify:v5`。本次截图、下载样本和逐项机器记录位于 `'+runDir+'`。','',
        ...assets.map(s=>'- `'+s+'`'),'', '| # | 区域 | 验证项 | 结果 | 实测 |','| ---: | --- | --- | --- | --- |',
        ...rows.map((r,i)=>'| '+(i+1)+' | '+r.map(escape).join(' | ')+' |'),'',
      ].join('\n'))
    }
  }
  if(failure) throw failure
  console.log('ALL PASS',rows.length,runDir)
}
main().catch(error=>{ console.error(error); process.exitCode=1 })
