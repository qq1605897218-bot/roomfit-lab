const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { spawnSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright-core')

const project = path.resolve(__dirname, '..')
const out = process.env.ROOMFIT_QA_DIR || 'D:/cc/RoomFit-Lab/work/v4-verification'
fs.mkdirSync(out, { recursive: true })
const runDir = fs.mkdtempSync(path.join(out, 'run-'))
const section = process.argv[2]
const results = [], errors = [], assets = [], seen = new Set(), used = new Set()
const wsKey = 'roomfit-lab.workspace.v4'
let browser, server, origin, version

async function check(group, name, fn) {
  try {
    const evidence = await fn()
    results.push([group, name, '通过', evidence || '断言通过'])
    console.log('PASS', group, name)
  } catch (error) {
    results.push([group, name, '失败', error.message])
    throw error
  }
}

function instrument() {
  const selector = 'button,summary,input:not([type=file]),select,textarea'
  const prior = JSON.parse(sessionStorage.getItem('audit.history') || '{}')
  const seen = new Set(prior.seen), used = new Set(prior.used)
  function id(n) {
    const context = n.closest('.quick-bar') ? '浮条' : n.closest('.rf-inspector') ? '属性' : ''
    if (n.matches('.rf-check-button')) return '体检 ' + n.parentElement.dataset.check
    let label = n.getAttribute('aria-label') || n.labels?.[0]?.innerText || n.innerText || n.title
    if (n.matches('summary')) label = n.firstElementChild?.tagName === 'SPAN' ? n.firstElementChild.innerText : n.innerText
    if (n.matches('.rf-check-more')) label = '展开或收起全部体检'
    if (n.closest('#export-menu') && n.querySelector('small')) label = n.querySelector('span').firstChild.textContent
    if (n.id === 'deck-depth') label = '阁楼进深'
    if (n.matches('.rf-range')) label = n.labels?.[0]?.firstChild?.textContent || label
    return context + ' ' + String(label || '').replace(/\s+/g, ' ').trim()
  }
  let queued = false
  function scan() {
    queued = false
    document.querySelectorAll(selector).forEach(n => {
      if (!n.matches(':disabled') && n.checkVisibility() && n.getBoundingClientRect().height) seen.add(id(n))
    })
  }
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan) } })
    .observe(document, { childList: true, subtree: true, attributes: true })
  for (const event of ['click','input','change','keydown','focusin']) {
    document.addEventListener(event, e => {
      const n = e.target.closest?.(selector)
      if (!e.isTrusted || !n) return
      if (n.matches('button,summary') && event !== 'click') return
      if (n.matches('input,select,textarea') && event === 'focusin' && !n.readOnly) return
      used.add(id(n))
    }, true)
  }
  window.auditControls = () => { scan(); return { seen: [...seen], used: [...used] } }
  addEventListener('pagehide', () => sessionStorage.setItem('audit.history', JSON.stringify(window.auditControls())))
}

async function runSuite(name) {
  const context = await browser.newContext({viewport:{width:1440,height:900},permissions:['clipboard-read','clipboard-write'],acceptDownloads:true,reducedMotion:'reduce'})
  await context.addInitScript(instrument)
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(name + ' / pageerror / ' + e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(name + ' / console.error / ' + e.text()) })
  page.setDefaultTimeout(5500)
  try {
    await page.goto(origin)
    await page.locator('.preset-card').first().waitFor()
    const b = (name, parent = page) => parent.getByRole('button', { name, exact: typeof name === 'string' })
    const tab = name => page.getByRole('tab',{name, exact:true})
    const ws = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), wsKey)
    const room = async () => { const s = await ws(); return s.rooms[s.active] }
    const selectPreset = async id => {
      const ids = ['area10','area20','area30','loft35','custom']
      assert.ok(ids.includes(id))
      await page.locator('.preset-card').nth(ids.indexOf(id)).click()
      assert.equal((await ws()).active,id)
    }
    const num = async (label, value) => { const field = page.getByLabel(label,{exact:true}); await field.fill(String(value)); await field.press('Tab') }
    const importRoom = async data => {
      const close = b('关闭提示')
      if (await close.isVisible()) await close.click()
      const chooser = page.waitForEvent('filechooser')
      await b('导入方案').click()
      await (await chooser).setFiles({name:'room.json',mimeType:'application/json',buffer:Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data))})
      await page.waitForFunction(() => /导入/.test(document.querySelector('.notice')?.textContent || ''))
    }
    await require('./verify-v4-' + name + '.cjs')({page,browser,context,origin,b,tab,ws,room,selectPreset,num,importRoom,check,runDir})
  } catch(e) {
    await page.screenshot({path:path.join(runDir,name+'-failure.png')}).catch(()=>{})
    if (!results.some(r => r[2] === '失败')) results.push([name, '执行', '失败', e.message])
    throw e
  } finally {
    const snapshot = await page.evaluate(() => window.auditControls()).catch(()=>({seen:[], used:[]}))
    snapshot.seen.forEach(k => seen.add(k))
    snapshot.used.forEach(k => used.add(k))
    await context.close()
  }
}

async function main() {
  let failure
  try {
    if (!section) for (const cmd of ['npx.cmd tsc --noEmit','npm.cmd run build']) {
      await check('构建',cmd,async () => {
        const env={...process.env,Path:'C:\\Program Files\\nodejs;'+(process.env.Path||'')}
        const p=spawnSync('cmd.exe',['/d','/c',cmd],{cwd:project,env,encoding:'utf8',windowsHide:true})
        assert.equal(p.status,0,p.stdout+'\n'+p.stderr)
        return '退出码 0'
      })
    }
    const vite = await import(pathToFileURL(path.join(project,'node_modules/vite/dist/node/index.js')).href)
    server = await vite.preview({root:project,configFile:false,logLevel:'error',build:{outDir:'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
    origin = 'http://127.0.0.1:' + server.httpServer.address().port
    const html = await (await fetch(origin)).text()
    for (const [,asset] of html.matchAll(/(?:src|href)="[^"]*?assets\/([^"]+\.(?:js|css))"/g)) {
      assets.push(asset + ' SHA-256 ' + createHash('sha256').update(fs.readFileSync(path.join(project,'dist/assets',asset))).digest('hex'))
    }
    assert.equal(assets.length,2)
    browser = await chromium.launch({executablePath:process.env.ROOMFIT_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--disable-extensions','--no-first-run']})
    version = browser.version()
    const suites = ['workspace','panels','plan','files','layout']
    if(section) assert.ok(suites.includes(section))
    for (const s of section ? [section] : suites) await runSuite(s)
    if (!section) await check('覆盖率','可见控件的真实事件',async () => {
      const missing = [...seen].filter(k => !used.has(k))
      assert.deepEqual(missing,[])
      return seen.size + ' 个可见控件标识均捕获到可信输入或点击事件。图中家具另以指针命中和坐标断言核验。'
    })
    await check('运行时','控制台与页面异常',async () => { assert.deepEqual(errors,[]); return 'console.error = 0，pageerror = 0' })
  } catch(e) { failure = e } finally {
    await browser?.close()
    if (server) {
      await server.close()
      await check('服务','关闭临时生产预览',async () => {
        assert.equal(await fetch(origin,{signal:AbortSignal.timeout(900)}).then(()=>true,()=>false),false)
        return origin + ' 已停止监听，复连失败。'
      })
    }
    fs.writeFileSync(path.join(runDir,'results.json'),JSON.stringify({version,origin,assets,results,errors,seen:[...seen],used:[...used]},null,2))
    if (!section) {
      const esc = s=>String(s).replace(/\s+/g,' ').replaceAll('|','\\|').slice(0,900)
      const lines=['# RoomFit Lab v4 交互与布局实测','',
        results.filter(r=>r[2]==='通过').length+' 项通过，'+results.filter(r=>r[2]==='失败').length+' 项失败。','',
        '测试日期 '+new Date().toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+'（上海）。Playwright 驱动本机 Chromium 内核的 Google Chrome '+version+'，访问构建产物 dist/。','',
        '每组测试使用独立的浏览器存储。截图、下载样本与完整机器记录保存在 \u0060'+runDir+'\u0060。运行 \u0060npm.cmd run verify:v4\u0060 可复测。','',
        ...assets.map(a=>'- \u0060'+a+'\u0060'),'',
        '| 序号 | 区域 | 验证项目 | 结果 | 实际观测 |','| ---: | --- | --- | :---: | --- |',
        ...results.map((r,i)=>'| '+(i+1)+' | '+r.map(esc).join(' | ')+' |'),'']
      fs.writeFileSync(path.join(project,'button_test_report.md'),lines.join('\n'))
    }
  }
  if(failure) throw failure
  console.log('ALL PASS', results.length, runDir)
}
main().catch(e=>{console.error('FAILED',runDir,e); process.exitCode=1})
