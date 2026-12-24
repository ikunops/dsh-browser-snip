'use strict'
// dsh-browser-snip 冒烟测试：工具栏注入(+与 dsh-webkit 共存)、截图浮层、
// 框选/缩放/标注工具/文字输入/撤销清空重选、复制/保存/插入输入框、Esc、卸载清理。
// 不依赖 DSH 进程；只需要 jsdom（devDependency，或设置 NODE_PATH）。

const fs = require('node:fs')
const path = require('node:path')
const { JSDOM } = require('jsdom')

const results = []
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === undefined ? '' : ' — ' + detail}`)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function flush(times = 12) {
  for (let i = 0; i < times; i += 1) await Promise.resolve()
  await sleep(15)
  for (let i = 0; i < times; i += 1) await Promise.resolve()
}

class FakeCtx {
  constructor(canvas) {
    this.canvas = canvas
    this.ops = []
    this.fillStyle = ''
    this.strokeStyle = ''
    this.lineWidth = 1
    this.lineCap = ''
    this.lineJoin = ''
    this.font = ''
    this.textBaseline = ''
    this.imageSmoothingEnabled = true
  }
  record(name, args) {
    this.ops.push({ name, args: Array.from(args || []) })
  }
  setTransform() { this.record('setTransform', arguments) }
  translate() { this.record('translate', arguments) }
  scale() { this.record('scale', arguments) }
  clearRect() { this.record('clearRect', arguments) }
  drawImage() { this.record('drawImage', arguments) }
  save() { this.record('save', arguments) }
  restore() { this.record('restore', arguments) }
  fillRect() { this.record('fillRect', arguments) }
  strokeRect() { this.record('strokeRect', arguments) }
  beginPath() { this.record('beginPath', arguments) }
  rect() { this.record('rect', arguments) }
  clip() { this.record('clip', arguments) }
  ellipse() { this.record('ellipse', arguments) }
  arc() { this.record('arc', arguments) }
  moveTo() { this.record('moveTo', arguments) }
  lineTo() { this.record('lineTo', arguments) }
  quadraticCurveTo() { this.record('quadraticCurveTo', arguments) }
  closePath() { this.record('closePath', arguments) }
  stroke() { this.record('stroke', arguments) }
  fill() { this.record('fill', arguments) }
  fillText() { this.record('fillText', arguments) }
  measureText(text) {
    return { width: String(text).length * 10 }
  }
}

class FakeImage {
  constructor() {
    this.naturalWidth = 1600
    this.naturalHeight = 1200
    this.width = 1600
    this.height = 1200
    this.complete = true
    this.onload = null
    this.onerror = null
  }
  set src(value) {
    this._src = value
    Promise.resolve().then(() => {
      if (typeof this.onload === 'function') this.onload()
    })
  }
  get src() {
    return this._src
  }
}

function makeHarness(options = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    pretendToBeVisual: true,
    url: 'https://dsh.test/',
  })
  const { window } = dom
  const { document } = window

  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1920 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1080 })
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 })

  window.HTMLCanvasElement.prototype.getContext = function getContext(type) {
    if (type !== '2d') return null
    if (!this._ctx) this._ctx = new FakeCtx(this)
    return this._ctx
  }
  window.HTMLCanvasElement.prototype.toBlob = function toBlob(callback, type) {
    callback(new window.Blob(['fake-png'], { type: type || 'image/png' }))
  }
  window.HTMLCanvasElement.prototype.toDataURL = function toDataURL() {
    return 'data:image/png;base64,ZmFrZQ=='
  }

  const clipboardWrites = []
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: {
      write: async (items) => {
        clipboardWrites.push(items)
      },
    },
  })
  class FakeClipboardItem {
    constructor(items) {
      this.items = items
    }
  }
  window.ClipboardItem = FakeClipboardItem
  window.URL.createObjectURL = () => 'blob:fake'
  window.URL.revokeObjectURL = () => {}

  const downloads = []
  const originalClick = window.HTMLAnchorElement.prototype.click
  window.HTMLAnchorElement.prototype.click = function click() {
    if (this.download) downloads.push({ download: this.download, href: this.href })
    else if (typeof originalClick === 'function') originalClick.call(this)
  }

  globalThis.window = window
  globalThis.document = document
  globalThis.MutationObserver = window.MutationObserver
  globalThis.Image = FakeImage
  globalThis.File = window.File
  globalThis.Blob = window.Blob
  globalThis.ClipboardItem = FakeClipboardItem
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: window.navigator })
  // jsdom 的 URL 与 Node URL 不是同一个对象；源码只会调用 createObjectURL/revokeObjectURL。
  globalThis.URL = window.URL

  // ── DOM fixture ──
  const root = document.createElement('div')
  const form = document.createElement('form')
  const box = document.createElement('div')
  const input = document.createElement('input')
  input.setAttribute('placeholder', '输入 HTTP(S) 地址')
  input.setAttribute('aria-label', '输入 HTTP(S) 地址')
  const submit = document.createElement('button')
  submit.setAttribute('type', 'submit')
  box.appendChild(input)
  box.appendChild(submit)
  form.appendChild(box)
  const hostOpen = document.createElement('button')
  hostOpen.setAttribute('type', 'button')
  hostOpen.className = 'hostTool'
  form.appendChild(hostOpen)
  root.appendChild(form)

  let picker = null
  let vp = null
  if (options.withWebkit !== false) {
    picker = document.createElement('button')
    picker.setAttribute('type', 'button')
    picker.setAttribute('data-webkit-trigger', '')
    picker.className = 'hostTool'
    box.after(picker)
    vp = document.createElement('button')
    vp.setAttribute('type', 'button')
    vp.setAttribute('data-webkit-vp-trigger', '')
    vp.className = 'hostTool'
    picker.after(vp)
  }

  const webview = document.createElement('webview')
  webview.setAttribute('data-sidebar-browser-frame', 'webview')
  webview.style.display = 'block'
  webview.getBoundingClientRect = () => ({
    left: 900, top: 100, width: 800, height: 600, right: 1700, bottom: 700, x: 900, y: 100,
    toJSON() { return this },
  })
  let captureCalls = 0
  webview.capturePage = async () => {
    captureCalls += 1
    if (typeof webview._captureImpl === 'function') return webview._captureImpl()
    return { toDataURL: () => 'data:image/png;base64,ZmFrZQ==' }
  }
  root.appendChild(webview)
  document.body.appendChild(root)

  // ── DSH service stubs ──
  let dictionary = {}
  const slotRegistrations = []
  const draftCalls = []
  const addCalls = []
  let fileActions = null
  const localeUnsubs = []
  const ctx = {
    locale: {
      bind: () => (key) => dictionary[key] || key,
      register: (_ns, dicts) => {
        dictionary = dicts.zh || {}
        return () => {}
      },
      subscribe: (cb) => {
        localeUnsubs.push(cb)
        return () => {}
      },
    },
    effect: (fn) => {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    slots: {
      inject: (name, factory) => {
        if (name === 'conversation.session.header.utilities') factory()
        return () => {}
      },
      register: (spec, component) => {
        slotRegistrations.push({ spec, component })
        return () => {}
      },
    },
    sessions: {
      scope: (sessionId) => ({
        get: (name) => {
          if (name !== 'conversation') return undefined
          return {
            createDrafts: (_sid, files, clearDraft) => {
              draftCalls.push({ sessionId: _sid, files, clearDraft })
              return files.map((_file, index) => ({ id: `draft-${draftCalls.length}-${index}` }))
            },
          }
        },
      }),
    },
    get: (name) => (name === 'fileActions' ? fileActions : undefined),
  }

  const effects = []
  const ReactStub = {
    useEffect: (fn) => {
      effects.push(fn)
    },
    createElement: () => null,
  }
  let capturedSpec = null
  window.__ModuleLoader__ = {
    load: (spec) => {
      capturedSpec = spec
    },
  }
  const clientPath = path.join(__dirname, '..', 'client.js')
  const source = fs.readFileSync(clientPath, 'utf8')
  const fn = new Function('window', 'globalThis', source)
  fn(window, globalThis)
  const mod = capturedSpec.factory((name) => {
    if (name === 'react') return ReactStub
    throw new Error('unexpected require: ' + name)
  })
  const dispose = mod.apply(ctx)

  // 渲染隐藏桥组件并触发它的 useEffect，让 buildBridge 可用。
  function mountBridge() {
    const reg = slotRegistrations[0]
    const injected = reg.spec.inject('session-1')
    const inputActions = {
      addAttachments: (ids) => {
        addCalls.push(ids)
        return true
      },
    }
    const rendered = reg.component({ ...injected, inputActions })
    if (rendered !== null) throw new Error('bridge should render null')
    if (effects.length === 0) throw new Error('bridge effect missing')
    effects[effects.length - 1]()
  }
  if (options.skipBridge !== true) mountBridge()

  const firePointer = (target, type, clientX, clientY) => {
    const event = new window.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY,
      button: 0,
    })
    target.dispatchEvent(event)
  }
  const fireKey = (target, key, extra = {}) => {
    const event = new window.KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...extra,
    })
    target.dispatchEvent(event)
  }
  const clickTrigger = () => {
    const trigger = document.querySelector('[data-browser-snip-trigger]')
    if (trigger === null) throw new Error('trigger missing')
    trigger.click()
  }

  return {
    dom,
    window,
    document,
    root,
    form,
    box,
    input,
    picker,
    vp,
    hostOpen,
    webview,
    ctx,
    mod,
    dispose,
    slotRegistrations,
    draftCalls,
    addCalls,
    clipboardWrites,
    downloads,
    get captureCalls() { return captureCalls },
    setFileActions: (value) => { fileActions = value },
    mountBridge,
    clickTrigger,
    firePointer,
    fireKey,
    triggerLocaleChange: () => localeUnsubs.forEach((cb) => cb()),
  }
}

async function openOverlay(h) {
  h.clickTrigger()
  await flush()
  const root = h.document.querySelector('[data-browser-snip-root]')
  if (root === null) throw new Error('overlay did not open')
  return {
    root,
    canvas: root.querySelector('[data-browser-snip-canvas]'),
    toolbar: root.querySelector('[data-browser-snip-toolbar]'),
    hint: root.querySelector('[data-browser-snip-hint]'),
  }
}

function selectRegion(h, overlay, x1, y1, x2, y2) {
  // webview frame: left=900 top=100 width=800 height=600
  h.firePointer(overlay.canvas, 'pointerdown', 900 + x1, 100 + y1)
  h.firePointer(h.window, 'pointermove', 900 + x2, 100 + y2)
  h.firePointer(h.window, 'pointerup', 900 + x2, 100 + y2)
}

function drawDrag(h, overlay, x1, y1, x2, y2) {
  h.firePointer(overlay.canvas, 'pointerdown', 900 + x1, 100 + y1)
  h.firePointer(h.window, 'pointermove', 900 + x2, 100 + y2)
  h.firePointer(h.window, 'pointerup', 900 + x2, 100 + y2)
}

async function main() {
  const h = makeHarness()
  const doc = h.document
  const win = h.window

  // ── 1. 工具栏注入与 dsh-webkit 共存 ──
  const trigger = doc.querySelector('[data-browser-snip-trigger]')
  check('trigger mounted inside the browser toolbar form',
    trigger !== null && trigger.parentElement === h.form && trigger.getAttribute('type') === 'button')
  check('trigger label and icon present',
    trigger.getAttribute('title') === '网页截图标注'
      && trigger.getAttribute('aria-label') === '网页截图标注'
      && trigger.querySelector('svg') !== null)
  check('trigger borrows the host toolbar button class', trigger.className === 'hostTool')
  check('existing dsh-webkit picker and viewport triggers are untouched',
    h.form.querySelector('[data-webkit-trigger]') === h.picker
      && h.form.querySelector('[data-webkit-vp-trigger]') === h.vp
      && h.picker.previousElementSibling === h.box)
  const style = doc.getElementById('dsh-browser-snip-style')
  check('style injects flex order rules placing snip left of the picker',
    style !== null
      && style.textContent.includes('> [data-browser-snip-trigger] { order: 1; }')
      && style.textContent.includes('> [data-webkit-trigger] { order: 2; }')
      && style.textContent.includes('> [data-webkit-vp-trigger] { order: 3; }'))
  check('bridge registered on conversation.session.header.utilities',
    h.slotRegistrations.length === 1
      && h.slotRegistrations[0].spec.name === 'conversation.session.header.utilities'
      && h.slotRegistrations[0].spec.id === 'browser-snip-bridge')

  // 宿主重渲染摘掉触发键后应补挂，且不重复。
  trigger.remove()
  await sleep(60)
  const reMounted = doc.querySelector('[data-browser-snip-trigger]')
  check('trigger re-mounted after being detached by a host re-render',
    reMounted !== null && reMounted.parentElement === h.form)
  check('only one trigger exists', doc.querySelectorAll('[data-browser-snip-trigger]').length === 1)

  // 语言切换更新 title。
  h.triggerLocaleChange()
  check('locale subscription refreshes trigger labels',
    reMounted.getAttribute('title') === '网页截图标注')

  // ── 2. 打开截图浮层 ──
  let overlay = await openOverlay(h)
  check('capturePage called once on trigger click', h.captureCalls === 1)
  check('overlay renders frozen snapshot canvas at the webview rect',
    overlay.root !== null && overlay.canvas.style.left === '900px'
      && overlay.canvas.style.top === '100px'
      && overlay.canvas.style.width === '800px'
      && overlay.canvas.style.height === '600px'
      && overlay.canvas.width === 800 && overlay.canvas.height === 600)
  check('canvas draws the snapshot image', overlay.canvas._ctx.ops.some((op) => op.name === 'drawImage'))
  check('toolbar hidden and hint visible before selection',
    overlay.toolbar.style.display === 'none' && overlay.hint.style.display !== 'none')
  check('all 8 resize handles exist but hidden before selection',
    overlay.root.querySelectorAll('[data-browser-snip-handle]').length === 8
      && overlay.root.querySelectorAll('[data-browser-snip-handle][style*="display: none"]').length === 8)

  // ── 3. 框选 + 选区大小写手/工具栏出现 ──
  selectRegion(h, overlay, 50, 50, 350, 350)
  check('drag selection creates a 300x300 selection and shows toolbar',
    overlay.toolbar.style.display === 'flex' && overlay.hint.style.display === 'none')
  const seHandle = overlay.root.querySelector('[data-browser-snip-handle="se"]')
  const nwHandle = overlay.root.querySelector('[data-browser-snip-handle="nw"]')
  check('handles positioned at selection corners',
    seHandle.style.display === 'block' && seHandle.style.left === '1250px' && seHandle.style.top === '450px'
      && nwHandle.style.left === '950px' && nwHandle.style.top === '150px')
  check('toolbar laid out near the selection',
    overlay.toolbar.style.left === '950px' && overlay.toolbar.style.top === '460px',
    `${overlay.toolbar.style.left}/${overlay.toolbar.style.top}`)

  // ── 4. 调整选区大小 ──
  h.firePointer(seHandle, 'pointerdown', 1250, 450)
  h.firePointer(win, 'pointermove', 1350, 550)
  h.firePointer(win, 'pointerup', 1350, 550)
  check('dragging the SE handle resizes the selection to 400x400',
    seHandle.style.left === '1350px' && seHandle.style.top === '550px'
      && nwHandle.style.left === '950px' && nwHandle.style.top === '150px')

  // 拖到边框外应被钳制在 frame 内（选区 50..350 → 50..800 / 50..600）。
  h.firePointer(seHandle, 'pointerdown', 1350, 550)
  h.firePointer(win, 'pointermove', 2500, 2000)
  h.firePointer(win, 'pointerup', 2500, 2000)
  check('resize is clamped to the frame',
    seHandle.style.left === '1700px' && seHandle.style.top === '700px')
  // 缩回 300x300 方便后面按 50..350 坐标操作（从 SE 往 NW 拖需再选一次更简单）。
  const rselHandle = overlay.root.querySelector('[data-browser-snip-handle="se"]')
  h.firePointer(rselHandle, 'pointerdown', 1700, 700)
  h.firePointer(win, 'pointermove', 1250, 450)
  h.firePointer(win, 'pointerup', 1250, 450)
  check('selection can be resized back',
    rselHandle.style.left === '1250px' && rselHandle.style.top === '450px')

  // ── 5. 各标注工具 ──
  const clickTool = (name) => {
    overlay.root.querySelector(`[data-tool="${name}"]`).click()
  }
  const shapeCount = () => Number(overlay.root.getAttribute('data-browser-snip-shapes'))
  const options = overlay.root.querySelector('[data-browser-snip-options]')
  const colorGroup = overlay.root.querySelector('[data-browser-snip-color-group]')
  const sizeGroup = overlay.root.querySelector('[data-browser-snip-size-group]')
  const sizeLabel = overlay.root.querySelector('[data-browser-snip-size-label]')
  check('options popover lives outside the main toolbar row',
    options !== null && overlay.toolbar.querySelector('[data-color]') === null
      && overlay.toolbar.querySelector('[data-size]') === null
      && colorGroup.parentElement === options && sizeGroup.parentElement === options)
  check('default tool is rect and active state reflects it',
    overlay.root.querySelector('[data-tool="rect"]').getAttribute('data-active') === 'true')
  check('rect shows a color + stroke popover under the active tool',
    options.style.display === 'flex' && options.getAttribute('data-for') === 'rect'
      && colorGroup.style.display === 'flex' && sizeGroup.style.display === 'flex'
      && colorGroup.querySelectorAll('[data-color]').length === 6
      && sizeGroup.querySelectorAll('[data-size]').length === 3
      && sizeLabel.textContent === '粗细')
  check('options popover is anchored below the toolbar row',
    parseFloat(options.style.top) > parseFloat(overlay.toolbar.style.top))
  const blueColor = overlay.root.querySelector('[data-color="#3b82f6"]')
  blueColor.click()
  check('clicking a color swatch activates it', blueColor.getAttribute('data-active') === 'true')
  const innerSize = overlay.root.querySelector('[data-size="2"]')
  innerSize.click()
  check('clicking a thickness activates it', innerSize.getAttribute('data-active') === 'true')
  // 切回中档，避免后面箭头/文字尺寸断言受粗档影响（这里也验证切回有效）。
  overlay.root.querySelector('[data-size="1"]').click()

  clickTool('mosaic')
  check('clicking mosaic moves the popover under mosaic and hides colors',
    options.getAttribute('data-for') === 'mosaic'
      && colorGroup.style.display === 'none'
      && overlay.root.querySelector('[data-browser-snip-options-sep]').style.display === 'none'
      && sizeGroup.style.display === 'flex'
      && sizeLabel.textContent === '马赛克强度'
      && parseFloat(options.style.top) > parseFloat(overlay.toolbar.style.top))
  clickTool('arrow')
  check('returning to a drawing tool restores the color swatches',
    options.getAttribute('data-for') === 'arrow' && colorGroup.style.display === 'flex'
      && sizeLabel.textContent === '粗细')

  clickTool('ellipse')
  drawDrag(h, overlay, 80, 80, 180, 160)
  check('ellipse drag adds a shape', shapeCount() === 1)
  check('ellipse draws with ctx.ellipse',
    overlay.canvas._ctx.ops.some((op) => op.name === 'ellipse'))
  clickTool('arrow')
  drawDrag(h, overlay, 100, 220, 220, 260)
  check('arrow drag adds a shape', shapeCount() === 2)
  check('arrow draws stroke + filled arrowhead',
    overlay.canvas._ctx.ops.filter((op) => op.name === 'fill').length >= 1)
  clickTool('line')
  drawDrag(h, overlay, 90, 90, 200, 120)
  check('line drag adds a shape', shapeCount() === 3)
  clickTool('rect')
  drawDrag(h, overlay, 200, 180, 320, 300)
  check('rect drag adds a shape', shapeCount() === 4)
  check('rect draws strokeRect', overlay.canvas._ctx.ops.some((op) => op.name === 'strokeRect'))
  clickTool('mosaic')
  check('mosaic keeps colors hidden when selected again',
    colorGroup.style.display === 'none' && sizeGroup.style.display === 'flex')
  const drawImageBefore = overlay.canvas._ctx.ops.filter((op) => op.name === 'drawImage').length
  drawDrag(h, overlay, 150, 150, 260, 230)
  check('mosaic drag adds a shape', shapeCount() === 5)
  check('mosaic draws an offscreen pixelated canvas onto the main canvas',
    overlay.canvas._ctx.ops.filter((op) => op.name === 'drawImage').length > drawImageBefore)
  clickTool('pen')
  h.firePointer(overlay.canvas, 'pointerdown', 900 + 70, 100 + 270)
  h.firePointer(win, 'pointermove', 900 + 90, 100 + 280)
  h.firePointer(win, 'pointermove', 900 + 110, 100 + 300)
  h.firePointer(win, 'pointermove', 900 + 130, 100 + 290)
  h.firePointer(win, 'pointerup', 900 + 130, 100 + 290)
  check('freehand pen drag adds a smooth path shape', shapeCount() === 6)
  check('pen draws a quadratic curve',
    overlay.canvas._ctx.ops.some((op) => op.name === 'quadraticCurveTo'))

  // ── 6. 文字标注（含 Esc 取消与 Enter 提交、输入时不关闭浮层） ──
  clickTool('text')
  h.firePointer(overlay.canvas, 'pointerdown', 900 + 150, 100 + 120)
  let textInput = overlay.root.querySelector('[data-browser-snip-text]')
  check('text tool opens an inline input at the clicked point',
    textInput !== null && textInput.style.left === '1050px' && textInput.style.top === '220px')
  textInput.value = '看这里'
  h.fireKey(textInput, 'Escape')
  check('Esc inside text input cancels only the text, not the overlay',
    overlay.root.isConnected && overlay.root.querySelector('[data-browser-snip-text]') === null
      && shapeCount() === 6)
  h.firePointer(overlay.canvas, 'pointerdown', 900 + 170, 100 + 140)
  textInput = overlay.root.querySelector('[data-browser-snip-text]')
  textInput.value = '指向这里'
  h.fireKey(textInput, 'Enter')
  check('Enter commits text as a shape', shapeCount() === 7
    && overlay.root.querySelector('[data-browser-snip-text]') === null)
  check('committed text is drawn with fillText',
    overlay.canvas._ctx.ops.some((op) => op.name === 'fillText' && op.args[0] === '指向这里'))

  // ── 7. 撤销 / 清空 / 重选 ──
  const undoBtn = overlay.root.querySelector('[data-action="undo"]')
  const clearBtn = overlay.root.querySelector('[data-action="clear"]')
  const reselectBtn = overlay.root.querySelector('[data-action="reselect"]')
  undoBtn.click()
  check('undo removes the last shape', shapeCount() === 6)
  win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }))
  check('Ctrl+Z undoes another shape', shapeCount() === 5)
  clearBtn.click()
  check('clear empties all shapes', shapeCount() === 0)
  reselectBtn.click()
  check('reselect hides toolbar and clears selection', overlay.toolbar.style.display === 'none'
    && options.style.display === 'none')
  // 重选后还能重新框选
  selectRegion(h, overlay, 40, 40, 340, 340)
  check('can select a new region after reselect', overlay.toolbar.style.display === 'flex'
    && options.style.display === 'flex')
  // 重新画一个箭头用于后续导出/插入
  clickTool('arrow')
  drawDrag(h, overlay, 80, 80, 200, 180)
  check('arrow ready for export', shapeCount() === 1)

  // ── 8. 插入输入框 ──
  overlay.root.querySelector('[data-action="insert"]').click()
  await flush()
  check('insert calls conversation.createDrafts with a PNG File',
    h.draftCalls.length === 1
      && h.draftCalls[0].sessionId === 'session-1'
      && h.draftCalls[0].files.length === 1
      && /\.png$/.test(h.draftCalls[0].files[0].name)
      && h.draftCalls[0].files[0].type === 'image/png'
      && h.draftCalls[0].clearDraft === true,
    h.draftCalls.length ? h.draftCalls[0].files[0].name : 'no draft call')
  check('insert passes draft ids to inputActions.addAttachments',
    h.addCalls.length === 1 && h.addCalls[0].length === 1 && h.addCalls[0][0].startsWith('draft-1-'))
  check('overlay closes and shows the attached toast after insert',
    doc.querySelector('[data-browser-snip-root]') === null
      && doc.querySelector('[data-browser-snip-toast]')?.textContent === '已把截图插入输入框')

  // ── 9. 复制到剪贴板 ──
  overlay = await openOverlay(h)
  selectRegion(h, overlay, 20, 20, 220, 220)
  overlay.root.querySelector('[data-action="copy"]').click()
  await flush()
  check('copy writes a PNG clipboard item and closes',
    h.clipboardWrites.length === 1
      && h.clipboardWrites[0].length === 1
      && h.clipboardWrites[0][0].items['image/png'] instanceof win.Blob
      && doc.querySelector('[data-browser-snip-root]') === null
      && doc.querySelector('[data-browser-snip-toast]')?.textContent === '已复制截图到剪贴板')

  // ── 10. 保存 PNG（走宿主 fileActions 服务） ──
  let savedArgs = null
  h.setFileActions({
    canSaveAs: true,
    save: async (payload, mode) => {
      savedArgs = { payload, mode, blob: await payload.read() }
      return { status: 'saved', path: 'C:/tmp/x.png' }
    },
  })
  overlay = await openOverlay(h)
  selectRegion(h, overlay, 20, 20, 320, 220)
  overlay.root.querySelector('[data-action="save"]').click()
  await flush()
  check('save uses host fileActions.save with PNG payload and saveAs mode',
    savedArgs !== null
      && savedArgs.mode === 'saveAs'
      && savedArgs.payload.name.endsWith('.png')
      && savedArgs.payload.mediaType === 'image/png'
      && savedArgs.blob instanceof win.Blob
      && doc.querySelector('[data-browser-snip-root]') === null
      && doc.querySelector('[data-browser-snip-toast]')?.textContent === '截图已保存')

  // ── 11. 键盘 Esc / Enter ──
  overlay = await openOverlay(h)
  selectRegion(h, overlay, 20, 20, 220, 220)
  win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  check('Esc closes the overlay', doc.querySelector('[data-browser-snip-root]') === null)

  overlay = await openOverlay(h)
  selectRegion(h, overlay, 20, 20, 220, 220)
  const draftsBefore = h.draftCalls.length
  win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  await flush()
  check('Enter inserts when a selection exists', h.draftCalls.length === draftsBefore + 1
    && doc.querySelector('[data-browser-snip-root]') === null)

  // ── 12. 错误与边界 ──
  // capturePage 失败：toast，不打开浮层
  h.webview._captureImpl = async () => {
    throw new Error('capture-boom')
  }
  const errorsBefore = []
  const oldError = console.error
  console.error = (...args) => errorsBefore.push(args.join(' '))
  h.clickTrigger()
  await flush()
  console.error = oldError
  check('capture failure shows a toast and does not open overlay',
    doc.querySelector('[data-browser-snip-root]') === null
      && doc.querySelector('[data-browser-snip-toast]')?.textContent === '截图失败，请刷新页面后重试')
  h.webview._captureImpl = null

  // 没有可见 webview
  const parent = h.webview.parentElement
  h.webview.remove()
  h.clickTrigger()
  await flush()
  check('missing visible webview shows the noWebview toast',
    doc.querySelector('[data-browser-snip-root]') === null
      && doc.querySelector('[data-browser-snip-toast]')?.textContent === '当前没有可截图的侧栏网页')
  parent.appendChild(h.webview)

  // 即使输入框桥接组件还没挂载，也不能挡住截图/标注；只有“插入输入框”才提示。
  const h4 = makeHarness({ skipBridge: true })
  const overlay4 = await openOverlay(h4)
  check('capture/overlay opens even when the composer bridge is not mounted yet',
    overlay4 !== null && h4.document.querySelector('[data-browser-snip-root]') !== null)
  selectRegion(h4, overlay4, 20, 20, 220, 220)
  overlay4.toolbar.querySelector('[data-action="insert"]').click()
  await flush()
  check('insert without a bridge shows attachFailed instead of blocking capture',
    h4.document.querySelector('[data-browser-snip-toast]')?.textContent === '插入输入框失败，请确认当前有打开的对话')

  // 没有 dsh-webkit 时按钮仍挂在地址框后面，不依赖对方的触发键。
  const h2 = makeHarness({ withWebkit: false })
  const trigger2 = h2.document.querySelector('[data-browser-snip-trigger]')
  check('without dsh-webkit the trigger mounts directly after the address box',
    trigger2 !== null && trigger2.previousElementSibling === h2.box
      && trigger2.parentElement === h2.form)

  // 卸载清理：去掉触发键、样式，并关闭仍打开的浮层。
  const h3 = makeHarness()
  const overlay3 = await openOverlay(h3)
  h3.dispose()
  check('dispose removes trigger, style and any open overlay',
    h3.document.querySelector('[data-browser-snip-trigger]') === null
      && h3.document.getElementById('dsh-browser-snip-style') === null
      && h3.document.querySelector('[data-browser-snip-root]') === null)
  void overlay3

  const failed = results.filter((entry) => !entry.ok)
  console.log(`\nBROWSER SNIP ${failed.length === 0 ? 'PASSED' : 'FAILED'} (${results.length - failed.length}/${results.length})`)
  process.exit(failed.length === 0 ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})