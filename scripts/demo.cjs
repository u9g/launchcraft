// Start Electron without inheriting Node mode from an Electron-based terminal.
const { spawnSync, execFileSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
if (!process.versions.electron) {
  delete process.env.ELECTRON_RUN_AS_NODE
  const run = spawnSync(require('electron'), [__filename], { stdio: 'inherit' })
  if (run.error) throw run.error
  process.exit(run.status ?? 1)
}

const { app, BrowserWindow } = require('electron')
const { setTimeout: wait } = require('node:timers/promises')
const output = path.resolve('out/demo')
const frames = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'launcher-demo-'))
app.setPath('userData', frames)
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.disableHardwareAcceleration()

async function record() {
  const win = new BrowserWindow({
    width: 1000, height: 650, frame: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'demo-preload.cjs'), backgroundThrottling: false }
  })
  const page = win.webContents
  await win.loadFile(path.resolve('out/renderer/index.html'))
  const js = (code) => page.executeJavaScript(code)
  await js('document.fonts.ready.then(() => true)')
  await wait(400)
  await js(`{
    const cursor = document.createElement('div')
    cursor.id = 'demo-pointer'
    cursor.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;width:18px;height:18px;border:2px solid white;background:#57d9a688;border-radius:50%;box-shadow:0 1px 5px #142335;transform:translate(-50%,-50%)'
    document.body.append(cursor)
  }`)
  let frame = 0
  let x = 330, y = 360
  async function hold(count) {
    await wait(90)
    const png = (await page.capturePage()).toPNG()
    for (let i = 0; i < count; i++) fs.writeFileSync(path.join(frames, frame++ + '.png'), png)
  }
  async function click(selector, text = '') {
    const target = await js(`(() => {
      const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
        .find(el => el.textContent.includes(${JSON.stringify(text)}))
      if (!el || el.disabled) throw Error('Missing demo control: ' + ${JSON.stringify(selector + text)})
      const r = el.getBoundingClientRect()
      return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]
    })()`)
    for (let n = 5; n; n--) {
      x += (target[0] - x) / n
      y += (target[1] - y) / n
      await js(`Object.assign(document.getElementById('demo-pointer').style,{left:'${x}px',top:'${y}px'}); true`)
      await hold(1)
    }
    for (const type of ['mouseDown', 'mouseUp']) {
      page.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 })
    }
    await wait(250)
    await hold(5)
  }
  await hold(12)
  await click('button[title="New instance"]')
  await click('#instance-name')
  await js("document.querySelector('#instance-name').select()")
  for (const part of ['Pine', ' Ridge']) { await page.insertText(part); await hold(3) }
  await click('#version-search')
  await page.insertText('1.21')
  await hold(6)
  await click('button', '1.21')
  await click('label', '1.21.4')
  await click('button', 'Create instance')
  await js("if (document.querySelector('h1')?.textContent !== 'Pine Ridge') throw Error('Creation failed')")
  await hold(7)
  await click('button', 'Launch')
  for (let i = 1; i <= 4; i++) {
    await js(`window.api.advance(${i})`)
    await wait(200)
    await hold(8)
  }
  await click('aside button', 'Creative')
  await click('aside button', 'Pine Ridge')
  await hold(12)
  win.destroy()
  fs.mkdirSync(output, { recursive: true })
  const encode = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '10',
    '-i', path.join(frames, '%d.png'), ...args], { stdio: 'inherit' })
  encode('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(output, 'launcher.mp4'))
  encode('-filter_complex', 'split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer', '-loop', '0', path.join(output, 'launcher.gif'))
}

app.on('window-all-closed', () => {})
app.whenReady().then(record).then(() => app.exit(0), (error) => { console.error(error); app.exit(1) })
process.on('exit', () => fs.rmSync(frames, { recursive: true, force: true }))
