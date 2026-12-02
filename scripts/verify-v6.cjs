const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright-core')

const project = path.resolve(__dirname, '..')
const outputRoot = process.env.ROOMFIT_QA_DIR || 'D:/cc/RoomFit-Lab-v6'
fs.mkdirSync(path.join(outputRoot, 'work'), { recursive: true })
const runDir = fs.mkdtempSync(path.join(outputRoot, 'work', 'chromium-'))
const downloadDir = path.join(outputRoot, 'downloads', path.basename(runDir))
fs.mkdirSync(downloadDir, { recursive: true })
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const feed = path.join(project, 'public/data/rent-benchmarks.json')
const updater = path.join(project, 'scripts/update-shanghai-rents.mjs')
const sourceHash = hash(feed), updaterHash = hash(updater)
const rows = [], consoleErrors = [], pageErrors = []
const suiteFilter = process.argv[2]
let browser, server, origin, browserVersion, failed

async function check(group, title, action) {
  try {
    const evidence = await action()
    rows.push([group, title, '通过', evidence])
    console.log('PASS', group, title, evidence || '')
  } catch (error) {
    rows.push([group, title, '失败', error.message])
    throw error
  }
}

async function runSuite(group, suite, mobile = false) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile, isMobile: mobile,
    acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'],
  })
  context.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(group + ' · ' + msg.text()) })
  context.on('weberror', event => pageErrors.push(group + ' · ' + event.error().message))
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  const b = (name, scope = page) => scope.getByRole('button', { name, exact: typeof name === 'string' })
  const nav = name => b(name, page.locator('.mini-tabbar'))
  const select = async id => {
    const labels = { area10: '10㎡ 单间', area20: '20㎡ 独卫', area30: '30㎡ 阳台', loft35: '35㎡ 复式', custom: '自定义' }
    await b(labels[id], page.locator('.mini-presets')).click()
    await page.waitForFunction(id => JSON.parse(localStorage.getItem('roomfit-lab.workspace.v6')).active === id, id)
  }
  const room = () => page.evaluate(() => {
    const ws = JSON.parse(localStorage.getItem('roomfit-lab.workspace.v6'))
    return ws.rooms[ws.active]
  })
  try {
    const response = page.waitForResponse(r => new URL(r.url()).pathname === '/data/rent-benchmarks.json')
    await page.goto(origin)
    assert.equal((await response).status(), 200)
    await page.locator('.mini-frame').waitFor()
    await suite({ page, b, nav, room, select, check: (title, action) => check(group, title, action), mobile, runDir, downloadDir })
  } catch (error) {
    await page.screenshot({ path: path.join(runDir, group + '-failure.png') }).catch(() => {})
    if (!rows.some(row => row[2] === '失败' && row[3] === error.message)) rows.push([group, '执行', '失败', error.message])
    throw error
  } finally {
    await context.close()
  }
}

async function main() {
  try {
    for (const cmd of ['npx.cmd tsc --noEmit', 'npm.cmd run build']) {
      await check('构建', cmd, async () => {
        const result = spawnSync('cmd.exe', ['/d', '/c', cmd], {
          cwd: project, env: { ...process.env, Path: 'C:\\Program Files\\nodejs;' + process.env.Path },
          encoding: 'utf8', windowsHide: true,
        })
        assert.equal(result.status, 0, result.stdout + result.stderr)
        return '退出码 0'
      })
    }
    const vite = await import('vite')
    server = await vite.preview({ root: project, configFile: false, logLevel: 'error',
      build: { outDir: 'dist' }, preview: { host: '127.0.0.1', port: 0, open: false } })
    origin = 'http://127.0.0.1:' + server.httpServer.address().port
    await check('构建', '生产资源与受保护的租金文件', async () => {
      const html = await (await fetch(origin)).text()
      assert.match(html, /RoomFit Lab v6/)
      const assets = Array.from(html.matchAll(/(?:src|href)="[^"]*?assets\/([^"]+\.(?:js|css))"/g), m => m[1])
      assert.ok(assets.some(a => a.endsWith('.js')) && assets.some(a => a.endsWith('.css')))
      const published = await (await fetch(origin + '/data/rent-benchmarks.json')).arrayBuffer()
      assert.equal(createHash('sha256').update(Buffer.from(published)).digest('hex'), sourceHash)
      return assets.join('、') + '。发布的 JSON 与源数据 SHA-256 均为 ' + sourceHash + '。'
    })
    browser = await chromium.launch({ executablePath: process.env.ROOMFIT_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true, args: ['--disable-background-networking', '--disable-extensions', '--no-first-run'] })
    browserVersion = browser.version()
    const { stage, shell, files } = require('./verify-v6-workspace.cjs')
    const suites = {
      stage: ['平面与三维', stage], shell: ['桌面与宽屏', shell], mobile: ['手机触屏', shell, true],
      roam: ['第一视角', './verify-v6-roam.cjs'], features: ['房型设施', './verify-v6-features.cjs'],
      rent: ['上海选址', './verify-v6-rent.cjs'], files: ['导出与兼容', files],
    }
    if (suiteFilter) assert.ok(Object.hasOwn(suites, suiteFilter), '未知测试分组')
    for (const [name, [group, load, mobile]] of Object.entries(suites)) {
      if (suiteFilter && suiteFilter !== name) continue
      try {
        const suite = typeof load === 'string' ? require(load) : load
        await runSuite(group, suite, mobile)
      } catch (error) {
        failed ||= error
        console.error('FAIL', group, error.stack)
        if (!rows.some(row => row[0] === group && row[2] === '失败')) rows.push([group, '执行', '失败', error.message])
      }
    }
    await check('运行时', '浏览器控制台与未捕获异常', async () => {
      assert.deepEqual(consoleErrors, [])
      assert.deepEqual(pageErrors, [])
      return 'console.error = 0，pageerror = 0'
    })
    await check('文件', '验证前后受保护文件逐字节一致', async () => {
      assert.equal(hash(feed), sourceHash)
      assert.equal(hash(updater), updaterHash)
      return '租金更新脚本 SHA-256 为 ' + updaterHash + '。'
    })
  } catch (error) {
    failed ||= error
  } finally {
    try { await browser?.close() } finally {
      if (server) await check('服务', '停止临时生产预览并重新连接', async () => {
        await server.close()
        const reachable = await fetch(origin, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false)
        assert.equal(reachable, false)
        return origin + ' 已关闭，端口复连失败。'
      })
    }
    const escapeCell = value => String(value ?? '').replaceAll('|', '\\|').replace(/\s+/g, ' ')
    const when = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
    if (!suiteFilter) fs.writeFileSync(path.join(project, 'button_test_report.md'), [
      '# RoomFit Lab v6 交互验证报告', '',
      rows.filter(row => row[2] === '通过').length + ' 项通过，' + rows.filter(row => row[2] === '失败').length + ' 项失败。', '',
      when + '（上海时间），Playwright 驱动本机 Google Chrome ' + (browserVersion || '未启动') + '，访问本次构建的 `dist/`。',
      '完整复测命令为 `npm.cmd run verify:v6`。桌面视口为 1440 × 900，触屏视口为 390 × 844。', '',
      '| 范围 | 测试 | 结果 | 实测记录 |', '| --- | --- | --- | --- |',
      ...rows.map(row => '| ' + row.map(escapeCell).join(' | ') + ' |'), '',
      '截图与逐项记录保存在 `' + runDir + '`，导出样本保存在 `' + downloadDir + '`。', '',
    ].join('\n'))
    fs.writeFileSync(path.join(runDir, 'results.json'), JSON.stringify({ when, browserVersion, rows, consoleErrors, pageErrors }, null, 2))
  }
  if (failed) throw failed
  console.log('ALL PASS', rows.length)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
