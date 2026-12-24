/**
 * dsh-browser-snip — Client half.
 *
 * Adds a scissors trigger to the right-Sidebar browser toolbar (left of
 * dsh-webkit's element-picker trigger). Clicking it snapshots the visible
 * sidebar webview via Electron's webview.capturePage(), freezes the snapshot
 * into an annotation overlay, and inserts the annotated PNG into the active
 * DSH composer (without sending).
 *
 * The capture/annotation editor is plain DOM + Canvas; the tiny React bridge
 * in `conversation.session.header.utilities` only borrows the active
 * conversation's createDrafts/inputActions services.
 */
window.__ModuleLoader__.load({
  id: 'dsh-browser-snip',
  factory: (require) => {
    'use strict'

    var module = { exports: {} }
    var exports = module.exports

    const React = require('react')

    const NS = 'browserSnip'
    const STYLE_ID = 'dsh-browser-snip-style'
    const BRIDGE_KEY = '__dshBrowserSnipBridge'
    const HANDLE_CURSORS = {
      nw: 'nwse-resize',
      n: 'ns-resize',
      ne: 'nesw-resize',
      e: 'ew-resize',
      se: 'nwse-resize',
      s: 'ns-resize',
      sw: 'nesw-resize',
      w: 'ew-resize',
    }
    const HANDLES = [
      { id: 'nw', sx: -1, sy: -1 },
      { id: 'n', sx: 0, sy: -1 },
      { id: 'ne', sx: 1, sy: -1 },
      { id: 'e', sx: 1, sy: 0 },
      { id: 'se', sx: 1, sy: 1 },
      { id: 's', sx: 0, sy: 1 },
      { id: 'sw', sx: -1, sy: 1 },
      { id: 'w', sx: -1, sy: 0 },
    ]
    const COLORS = ['#e53935', '#f59e0b', '#22c55e', '#3b82f6', '#ffffff', '#111827']
    const SIZES = [
      { id: 's', stroke: 2, font: 16 },
      { id: 'm', stroke: 4, font: 21 },
      { id: 'l', stroke: 7, font: 28 },
    ]
    const TOOLS = ['rect', 'ellipse', 'arrow', 'line', 'pen', 'text', 'mosaic']
    const TOOL_LABEL_KEYS = {
      rect: 'toolRect',
      ellipse: 'toolEllipse',
      arrow: 'toolArrow',
      line: 'toolLine',
      pen: 'toolPen',
      text: 'toolText',
      mosaic: 'toolMosaic',
    }

    const zh = {
      trigger: '网页截图标注',
      hintSelect: '拖动框选要截取的网页区域 · Esc 取消',
      optionsLabel: '工具样式',
      toolRect: '方框',
      toolEllipse: '椭圆',
      toolArrow: '箭头',
      toolLine: '直线',
      toolPen: '手写',
      toolText: '文字',
      toolMosaic: '马赛克',
      colorLabel: '颜色',
      strokeLabel: '粗细',
      fontLabel: '字号',
      mosaicLabel: '马赛克强度',
      sizeS: '细',
      sizeM: '中',
      sizeL: '粗',
      undo: '撤销 (Ctrl+Z)',
      clear: '清空标注',
      reselect: '重新框选',
      copy: '复制到剪贴板',
      save: '保存 PNG',
      cancel: '取消 (Esc)',
      insert: '插入输入框',
      textPlaceholder: '输入文字，回车确认',
      noSession: '请先打开一个对话，再使用网页截图标注',
      noWebview: '当前没有可截图的侧栏网页',
      desktopOnly: '侧栏网页截图仅支持 DSH 桌面端',
      captureFailed: '截图失败，请刷新页面后重试',
      attached: '已把截图插入输入框',
      attachFailed: '插入输入框失败，请确认当前有打开的对话',
      copied: '已复制截图到剪贴板',
      copyFailed: '复制失败，请改用保存或插入',
      saved: '截图已保存',
      saveFailed: '保存失败',
    }

    const en = {
      trigger: 'Screenshot & annotate page',
      hintSelect: 'Drag to select a region of the page · Esc to cancel',
      optionsLabel: 'Tool options',
      toolRect: 'Box',
      toolEllipse: 'Ellipse',
      toolArrow: 'Arrow',
      toolLine: 'Line',
      toolPen: 'Pen',
      toolText: 'Text',
      toolMosaic: 'Mosaic',
      colorLabel: 'Color',
      strokeLabel: 'Thickness',
      fontLabel: 'Font size',
      mosaicLabel: 'Mosaic strength',
      sizeS: 'Thin',
      sizeM: 'Medium',
      sizeL: 'Thick',
      undo: 'Undo (Ctrl+Z)',
      clear: 'Clear annotations',
      reselect: 'Reselect',
      copy: 'Copy to clipboard',
      save: 'Save PNG',
      cancel: 'Cancel (Esc)',
      insert: 'Insert into composer',
      textPlaceholder: 'Text, Enter to confirm',
      noSession: 'Open a conversation before using browser screenshot',
      noWebview: 'No sidebar webpage available to capture',
      desktopOnly: 'Sidebar webpage capture is desktop-only',
      captureFailed: 'Capture failed; refresh the page and try again',
      attached: 'Screenshot added to the composer',
      attachFailed: 'Could not attach; make sure a conversation is open',
      copied: 'Screenshot copied to clipboard',
      copyFailed: 'Copy failed; try Save or Insert instead',
      saved: 'Screenshot saved',
      saveFailed: 'Save failed',
    }

    const svg = (inner) => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" '
      + 'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" '
      + 'aria-hidden="true">' + inner + '</svg>'

    const ICONS = {
      shot: svg('<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>'),
      rect: svg('<rect x="3" y="3" width="18" height="18" rx="2"/>'),
      ellipse: svg('<circle cx="12" cy="12" r="9"/>'),
      arrow: svg('<path d="M5 19 19 5"/><path d="M11 5h8v8"/>'),
      line: svg('<path d="M5 19 19 5"/>'),
      pen: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
      text: svg('<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>'),
      mosaic: svg('<rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="9" y="9" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/><rect x="15" y="15" width="6" height="6"/>'),
      undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
      clear: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/>'),
      reselect: svg('<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>'),
      copy: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
      save: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'),
      cancel: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
      insert: svg('<path d="M20 6 9 17l-5-5"/>'),
    }

    const CSS = `
[data-browser-snip-trigger] {
  width: 28px; height: 28px; flex: none; padding: 0; border: 0; background: 0 0;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: var(--dsw-radius-sm, 6px); cursor: pointer;
  color: var(--dsw-alias-label-secondary);
}
[data-browser-snip-trigger]:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
[data-browser-snip-trigger]:focus-visible {
  outline: 2px solid var(--dsw-alias-text-accent, #4c9aff);
  outline-offset: -2px;
}
[data-browser-snip-trigger] > svg {
  display: block; width: 16px; height: 16px; pointer-events: none;
}
/* The toolbar form is a flex row; keep DOM order intact so dsh-webkit's
   sibling checks never ping-pong, and place the shot button visually between
   the address box and the element picker with flex order. */
form:has(> [data-browser-snip-trigger]) > [data-browser-snip-trigger] { order: 1; }
form:has(> [data-browser-snip-trigger]) > [data-webkit-trigger] { order: 2; }
form:has(> [data-browser-snip-trigger]) > [data-webkit-vp-trigger] { order: 3; }
form:has(> [data-browser-snip-trigger]) > :not([data-browser-snip-trigger]):not([data-webkit-trigger]):not([data-webkit-vp-trigger]):not(:has(> input[placeholder][aria-label])) { order: 4; }

[data-browser-snip-root] {
  position: fixed; inset: 0; z-index: 100200; background: rgba(0, 0, 0, .35);
  font-family: var(--dsw-font-family, system-ui); color: var(--dsw-alias-label-primary, #fff);
  -webkit-user-select: none; user-select: none;
}
[data-browser-snip-canvas] {
  position: fixed; display: block; background: #000; touch-action: none; cursor: crosshair;
}
[data-browser-snip-handle] {
  position: fixed; z-index: 2; width: 9px; height: 9px; box-sizing: border-box;
  margin: -4.5px 0 0 -4.5px; padding: 0; border-radius: 50%;
  border: 1.5px solid var(--dsw-alias-text-accent, #4c9aff);
  background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, .35); touch-action: none;
}
[data-browser-snip-handle][data-handle="nw"], [data-browser-snip-handle][data-handle="se"] { cursor: nwse-resize; }
[data-browser-snip-handle][data-handle="ne"], [data-browser-snip-handle][data-handle="sw"] { cursor: nesw-resize; }
[data-browser-snip-handle][data-handle="n"], [data-browser-snip-handle][data-handle="s"] { cursor: ns-resize; }
[data-browser-snip-handle][data-handle="e"], [data-browser-snip-handle][data-handle="w"] { cursor: ew-resize; }
[data-browser-snip-hint] {
  position: fixed; z-index: 2; top: 12px; left: 50%; transform: translateX(-50%);
  max-width: calc(100vw - 24px); padding: 6px 12px; border-radius: 999px;
  background: rgba(0, 0, 0, .72); color: #fff; font-size: 12px; line-height: 1.4;
  white-space: nowrap; pointer-events: none; box-shadow: 0 2px 10px rgba(0, 0, 0, .25);
}
[data-browser-snip-toolbar] {
  position: fixed; z-index: 3; display: flex; flex-wrap: wrap; align-items: center;
  gap: 4px; padding: 6px 8px; box-sizing: border-box; max-width: calc(100vw - 16px);
  border-radius: 12px; border: 1px solid var(--dsw-alias-border-inverted, rgba(255, 255, 255, .16));
  background: var(--dsw-alias-bg-layer-2, #2c2c2e);
  box-shadow: var(--dsw-shadow-lv3, 0 10px 30px rgba(0, 0, 0, .35));
  color: var(--dsw-alias-label-primary, #fff); font-size: 12px;
}
[data-browser-snip-options] {
  position: fixed; z-index: 4; display: flex; align-items: center; gap: 6px;
  box-sizing: border-box; max-width: calc(100vw - 16px); padding: 4px 8px;
  border-radius: 10px; border: 1px solid var(--dsw-alias-border-inverted, rgba(255, 255, 255, .16));
  background: var(--dsw-alias-bg-layer-2, #2c2c2e);
  box-shadow: var(--dsw-shadow-lv3, 0 10px 30px rgba(0, 0, 0, .35));
  color: var(--dsw-alias-label-primary, #fff); font-size: 12px;
}
.dsh-bsnip-group { display: flex; align-items: center; gap: 4px; flex: none; }
.dsh-bsnip-group-label {
  color: var(--dsw-alias-label-tertiary, #888); font-size: 11px; line-height: 1;
  white-space: nowrap; margin: 0 2px 0 1px;
}
.dsh-bsnip-btn {
  width: 26px; height: 26px; flex: none; display: inline-flex; align-items: center;
  justify-content: center; padding: 0; border: 0; border-radius: var(--dsw-radius-sm, 6px);
  background: transparent; color: var(--dsw-alias-label-secondary, #bbb);
  cursor: pointer; font: inherit;
}
.dsh-bsnip-btn:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary, #fff);
  background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, .1));
}
.dsh-bsnip-btn[data-active="true"] {
  color: var(--dsw-alias-label-primary-foreground, #fff);
  background: var(--dsw-alias-text-accent, #4c9aff);
}
.dsh-bsnip-btn:disabled { opacity: .35; cursor: default; }
.dsh-bsnip-btn:focus-visible, .dsh-bsnip-color:focus-visible {
  outline: 2px solid var(--dsw-alias-text-accent, #4c9aff); outline-offset: 1px;
}
.dsh-bsnip-btn svg { display: block; width: 16px; height: 16px; pointer-events: none; }
.dsh-bsnip-sep {
  width: 1px; height: 18px; flex: none; margin: 0 3px;
  background: var(--dsw-alias-border-inverted, rgba(255, 255, 255, .16));
}
.dsh-bsnip-color {
  width: 18px; height: 18px; flex: none; padding: 0; margin: 0 2px; box-sizing: border-box;
  border-radius: 50%; border: 2px solid transparent; cursor: pointer;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, .25) inset;
}
.dsh-bsnip-color[data-active="true"] {
  border-color: var(--dsw-alias-label-primary, #fff);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, .55);
}
.dsh-bsnip-width-dot { display: block; border-radius: 50%; background: currentColor; }
.dsh-bsnip-action { width: auto; height: 28px; padding: 0 8px; font-size: 12px; white-space: nowrap; }
.dsh-bsnip-primary {
  background: var(--dsw-alias-text-accent, #4c9aff);
  color: var(--dsw-alias-label-primary-foreground, #fff);
}
.dsh-bsnip-primary:hover:not(:disabled) {
  background: var(--dsw-alias-text-accent, #4c9aff); filter: brightness(1.08);
  color: var(--dsw-alias-label-primary-foreground, #fff);
}
[data-browser-snip-text] {
  position: fixed; z-index: 4; box-sizing: border-box; width: 200px; padding: 4px 8px;
  border: 1px solid var(--dsw-alias-text-accent, #4c9aff); border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2, #2c2c2e);
  color: var(--dsw-alias-label-primary, #fff);
  font: 14px/1.4 var(--dsw-font-family, system-ui); outline: none;
}
[data-browser-snip-text]::placeholder { color: var(--dsw-alias-label-tertiary, #888); }
[data-browser-snip-toast] {
  position: fixed; z-index: 100300; left: 50%; bottom: 28px; transform: translateX(-50%);
  max-width: calc(100vw - 32px); padding: 7px 14px; border-radius: 999px;
  background: rgba(0, 0, 0, .82); color: #fff; font-size: 12px; line-height: 1.5;
  pointer-events: none; box-shadow: 0 6px 20px rgba(0, 0, 0, .3);
  font-family: var(--dsw-font-family, system-ui);
}
`

    // ───────────────────────── module state ─────────────────────────

    let translate = (key) => key
    let pluginCtx = null
    let bridge = null
    let activeOverlay = null
    let opening = false
    let toastTimer = 0
    let toastEl = null

    function t(key) {
      try {
        const value = translate(key)
        return typeof value === 'string' && value !== '' ? value : key
      } catch {
        return key
      }
    }

    function showToast(message) {
      if (!message || !document.body) return
      if (toastEl !== null && toastEl.isConnected) toastEl.remove()
      if (toastTimer !== 0) window.clearTimeout(toastTimer)
      const el = document.createElement('div')
      el.setAttribute('data-browser-snip-toast', '')
      el.textContent = message
      document.body.appendChild(el)
      toastEl = el
      toastTimer = window.setTimeout(() => {
        toastTimer = 0
        if (toastEl === el) toastEl = null
        el.remove()
      }, 2400)
    }

    function installStyle() {
      let style = document.getElementById(STYLE_ID)
      if (style === null) {
        style = document.createElement('style')
        style.id = STYLE_ID
        ;(document.head || document.documentElement).appendChild(style)
      }
      style.textContent = CSS
      return style
    }

    // ───────────────────────── composer bridge ─────────────────────────

    function SnipBridge(props) {
      const createDrafts = props.createDrafts
      const inputActions = props.inputActions
      const sessionId = props.sessionId
      React.useEffect(() => {
        // Store the accessor on window as well as the module variable:
        // when DSH hot-reloads the linked client module the React tree (and
        // this already-mounted bridge) stays alive, so the new module instance
        // must still be able to read the live composer services.
        const token = {
          createDrafts,
          inputActions,
          sessionId,
          get: () => ({ createDrafts, inputActions, sessionId }),
        }
        bridge = token
        try { window[BRIDGE_KEY] = token } catch { /* ignore */ }
        return () => {
          if (bridge === token) bridge = null
          try { if (window[BRIDGE_KEY] === token) delete window[BRIDGE_KEY] } catch { /* ignore */ }
        }
      }, [createDrafts, inputActions, sessionId])
      return null
    }

    function currentBridge() {
      if (bridge !== null) return bridge
      try {
        const shared = window[BRIDGE_KEY]
        if (shared && typeof shared.get === 'function') return shared.get()
        return shared || null
      } catch {
        return null
      }
    }

    async function attachViaBridge(file) {
      const current = currentBridge()
      if (current === null || typeof current.createDrafts !== 'function') throw new Error('no-bridge')
      const ids = current.createDrafts([file])
      if (!current.inputActions || typeof current.inputActions.addAttachments !== 'function') {
        throw new Error('no-input-actions')
      }
      const ok = current.inputActions.addAttachments(ids)
      if (ok === false) throw new Error('attach-rejected')
      if (ok !== undefined && ok !== null && typeof ok.then === 'function') {
        const resolved = await ok
        if (resolved === false) throw new Error('attach-rejected')
      }
    }

    async function saveBlobThroughHost(blob, name) {
      let actions = null
      try {
        actions = pluginCtx && typeof pluginCtx.get === 'function' ? pluginCtx.get('fileActions') : null
      } catch {
        actions = null
      }
      if (actions !== null && actions !== undefined && typeof actions.save === 'function') {
        const mode = actions.canSaveAs ? 'saveAs' : 'download'
        const result = await actions.save({ read: async () => blob, name, mediaType: 'image/png' }, mode)
        return result && typeof result.status === 'string' ? result.status : 'saved'
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      a.remove()
      if (typeof URL.revokeObjectURL === 'function') {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      return 'requested'
    }

    // ───────────────────────── toolbar trigger ─────────────────────────

    function findVisibleWebview() {
      // Desktop mounts the sidebar page as <webview data-sidebar-browser-frame>;
      // web builds use <iframe> with the same hook. Prefer the tagged webviews,
      // then fall back to any visible <webview> in the document.
      let frames = Array.from(document.querySelectorAll('webview[data-sidebar-browser-frame]'))
      if (frames.length === 0) frames = Array.from(document.querySelectorAll('webview'))
      let best = null
      let bestArea = 0
      for (const frame of frames) {
        const rect = frame.getBoundingClientRect()
        let width = rect.width
        let height = rect.height
        if (width < 80 || height < 80) {
          // Some Electron builds report an empty client rect on the custom
          // element itself while offsetWidth/offsetHeight still carry the box.
          width = frame.offsetWidth || 0
          height = frame.offsetHeight || 0
        }
        if (width < 80 || height < 80) continue
        let style = null
        try {
          style = window.getComputedStyle ? window.getComputedStyle(frame) : null
        } catch {
          style = null
        }
        if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) continue
        const area = width * height
        if (area > bestArea) {
          best = frame
          bestArea = area
        }
      }
      return best
    }

    function mountTriggers() {
      const inputs = document.querySelectorAll('form input[placeholder][aria-label]')
      for (const input of inputs) {
        if (input.getAttribute('placeholder') !== input.getAttribute('aria-label')) continue
        const form = input.closest('form')
        if (form === null) continue
        if (form.querySelector('button[type="submit"]') === null) continue
        const existing = form.querySelector('[data-browser-snip-trigger]')
        if (existing !== null) {
          existing.setAttribute('aria-label', t('trigger'))
          existing.setAttribute('title', t('trigger'))
          continue
        }
        const trigger = document.createElement('button')
        trigger.setAttribute('type', 'button')
        trigger.setAttribute('data-browser-snip-trigger', '')
        trigger.setAttribute('aria-label', t('trigger'))
        trigger.setAttribute('title', t('trigger'))
        trigger.innerHTML = ICONS.shot
        const neighbour = form.querySelector('[data-webkit-trigger]') || form.querySelector('button[type="button"]')
        if (neighbour !== null && neighbour.className !== '') trigger.className = neighbour.className
        trigger.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          void openSnip()
        })
        const box = input.parentElement
        if (form.querySelector('[data-webkit-trigger]') !== null) {
          // DOM order stays after existing triggers; CSS order puts us left of
          // the picker and keeps dsh-webkit's sibling checks stable.
          form.appendChild(trigger)
        } else if (box !== null && box.parentElement === form) {
          box.after(trigger)
        } else {
          form.appendChild(trigger)
        }
      }
    }

    // ───────────────────────── capture + overlay ─────────────────────────

    async function openSnip() {
      if (activeOverlay !== null || opening) return
      const frame = findVisibleWebview()
      if (frame === null) {
        showToast(t('noWebview'))
        return
      }
      if (typeof frame.capturePage !== 'function') {
        showToast(t('desktopOnly'))
        return
      }
      opening = true
      try {
        const shot = await captureFrame(frame)
        if (activeOverlay !== null) return
        activeOverlay = createOverlay(shot)
      } catch (error) {
        console.error('[dsh-browser-snip] capture failed', error)
        const message = error && error.message === 'desktop-only' ? t('desktopOnly') : t('captureFailed')
        showToast(message)
      } finally {
        opening = false
      }
    }

    async function captureFrame(frame) {
      const box = frame.getBoundingClientRect()
      if (box.width < 8 || box.height < 8) throw new Error('empty-frame')
      const native = await frame.capturePage()
      let data = ''
      if (typeof native === 'string') data = native
      else if (native !== null && native !== undefined && typeof native.toDataURL === 'function') {
        data = await native.toDataURL()
      }
      if (typeof data !== 'string' || data === '') throw new Error('capture-empty')
      const img = await loadImage(data)
      const naturalWidth = img.naturalWidth || img.width || box.width
      const naturalHeight = img.naturalHeight || img.height || box.height
      if (!(naturalWidth > 0) || !(naturalHeight > 0)) throw new Error('image-decode')
      return {
        img,
        rect: { left: box.left, top: box.top, width: box.width, height: box.height },
        scaleX: naturalWidth / box.width,
        scaleY: naturalHeight / box.height,
      }
    }

    function loadImage(src) {
      return new Promise((resolve, reject) => {
        const img = new Image()
        let settled = false
        img.onload = () => {
          if (settled) return
          settled = true
          resolve(img)
        }
        img.onerror = () => {
          if (settled) return
          settled = true
          reject(new Error('image-decode'))
        }
        img.src = src
        if (img.complete && img.naturalWidth > 0 && !settled) {
          settled = true
          resolve(img)
        }
      })
    }

    function clamp(value, min, max) {
      return Math.min(max, Math.max(min, value))
    }

    function rectBetween(a, b) {
      return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        w: Math.abs(b.x - a.x),
        h: Math.abs(b.y - a.y),
      }
    }

    function pointInRect(pt, sel) {
      return pt.x >= sel.x && pt.x <= sel.x + sel.w && pt.y >= sel.y && pt.y <= sel.y + sel.h
    }

    function resizeRect(orig, edge, pt, frameW, frameH) {
      let l = orig.x
      let t = orig.y
      let r = orig.x + orig.w
      let b = orig.y + orig.h
      const x = clamp(pt.x, 0, frameW)
      const y = clamp(pt.y, 0, frameH)
      if (edge.indexOf('w') !== -1) l = Math.min(x, r - 8)
      if (edge.indexOf('e') !== -1) r = Math.max(x, l + 8)
      if (edge.indexOf('n') !== -1) t = Math.min(y, b - 8)
      if (edge.indexOf('s') !== -1) b = Math.max(y, t + 8)
      return { x: l, y: t, w: r - l, h: b - t }
    }

    function isMeaningfulShape(shape) {
      if (shape === null || shape === undefined) return false
      if (shape.type === 'pen') return Array.isArray(shape.points) && shape.points.length >= 2
      const dx = Math.abs(shape.x2 - shape.x1)
      const dy = Math.abs(shape.y2 - shape.y1)
      if (shape.type === 'line' || shape.type === 'arrow') return Math.hypot(dx, dy) >= 4
      return dx >= 3 && dy >= 3
    }

    function drawShape(ctx, shape, img, frame) {
      if (!shape) return
      const stroke = shape.stroke || 4
      ctx.save()
      ctx.strokeStyle = shape.color
      ctx.fillStyle = shape.color
      ctx.lineWidth = stroke
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      if (shape.type === 'rect') {
        const x = Math.min(shape.x1, shape.x2)
        const y = Math.min(shape.y1, shape.y2)
        ctx.strokeRect(x, y, Math.abs(shape.x2 - shape.x1), Math.abs(shape.y2 - shape.y1))
      } else if (shape.type === 'ellipse') {
        const x = Math.min(shape.x1, shape.x2)
        const y = Math.min(shape.y1, shape.y2)
        const w = Math.abs(shape.x2 - shape.x1)
        const h = Math.abs(shape.y2 - shape.y1)
        ctx.beginPath()
        ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
        ctx.stroke()
      } else if (shape.type === 'line') {
        ctx.beginPath()
        ctx.moveTo(shape.x1, shape.y1)
        ctx.lineTo(shape.x2, shape.y2)
        ctx.stroke()
      } else if (shape.type === 'arrow') {
        const dx = shape.x2 - shape.x1
        const dy = shape.y2 - shape.y1
        const len = Math.hypot(dx, dy)
        ctx.beginPath()
        ctx.moveTo(shape.x1, shape.y1)
        ctx.lineTo(shape.x2, shape.y2)
        ctx.stroke()
        if (len > 0.5) {
          const angle = Math.atan2(dy, dx)
          const head = Math.min(Math.max(9, stroke * 3), Math.max(4, len * 0.75))
          ctx.beginPath()
          ctx.moveTo(shape.x2, shape.y2)
          ctx.lineTo(shape.x2 - head * Math.cos(angle - 0.45), shape.y2 - head * Math.sin(angle - 0.45))
          ctx.lineTo(shape.x2 - head * Math.cos(angle + 0.45), shape.y2 - head * Math.sin(angle + 0.45))
          ctx.closePath()
          ctx.fill()
        }
      } else if (shape.type === 'pen') {
        const pts = shape.points || []
        if (pts.length === 1) {
          ctx.beginPath()
          ctx.arc(pts[0].x, pts[0].y, Math.max(1, stroke / 2), 0, Math.PI * 2)
          ctx.fill()
        } else if (pts.length >= 2) {
          ctx.beginPath()
          ctx.moveTo(pts[0].x, pts[0].y)
          for (let i = 1; i < pts.length - 1; i += 1) {
            const p = pts[i]
            const next = pts[i + 1]
            ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2)
          }
          const last = pts[pts.length - 1]
          ctx.lineTo(last.x, last.y)
          ctx.stroke()
        }
      } else if (shape.type === 'text') {
        const text = shape.text || ''
        if (text !== '') {
          ctx.font = '600 ' + (shape.font || 21) + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif'
          ctx.textBaseline = 'top'
          ctx.fillText(text, shape.x, shape.y)
        }
      } else if (shape.type === 'mosaic') {
        const x = Math.min(shape.x1, shape.x2)
        const y = Math.min(shape.y1, shape.y2)
        const w = Math.abs(shape.x2 - shape.x1)
        const h = Math.abs(shape.y2 - shape.y1)
        if (w >= 1 && h >= 1) {
          const imgW = img.naturalWidth || img.width || frame.width
          const imgH = img.naturalHeight || img.height || frame.height
          const block = Math.max(8, stroke * 3)
          const sw = Math.max(1, Math.round(w / block))
          const sh = Math.max(1, Math.round(h / block))
          const tmp = document.createElement('canvas')
          tmp.width = sw
          tmp.height = sh
          const tctx = tmp.getContext('2d')
          if (tctx !== null) {
            const sx = (x / frame.width) * imgW
            const sy = (y / frame.height) * imgH
            const swp = Math.max(1, (w / frame.width) * imgW)
            const shp = Math.max(1, (h / frame.height) * imgH)
            tctx.imageSmoothingEnabled = false
            tctx.drawImage(img, sx, sy, swp, shp, 0, 0, sw, sh)
            ctx.imageSmoothingEnabled = false
            ctx.beginPath()
            ctx.rect(x, y, w, h)
            ctx.clip()
            ctx.drawImage(tmp, 0, 0, sw, sh, x, y, w, h)
          }
        }
      }
      ctx.restore()
    }

    function canvasToBlob(canvas) {
      return new Promise((resolve, reject) => {
        if (typeof canvas.toBlob !== 'function') {
          reject(new Error('encode'))
          return
        }
        canvas.toBlob((blob) => {
          if (blob === null || blob === undefined) reject(new Error('encode'))
          else resolve(blob)
        }, 'image/png')
      })
    }

    function makeFileName() {
      const d = new Date()
      const pad = (n) => String(n).padStart(2, '0')
      return 'browser-snip-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate())
        + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.png'
    }

    function makeButton(className, icon, label, onClick, attr) {
      const btn = document.createElement('button')
      btn.setAttribute('type', 'button')
      btn.className = className
      if (attr) {
        for (const [key, value] of Object.entries(attr)) btn.setAttribute(key, value)
      }
      if (label) {
        btn.setAttribute('title', label)
        btn.setAttribute('aria-label', label)
      }
      if (icon) btn.innerHTML = icon
      btn.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        onClick(event)
      })
      return btn
    }

    function createOverlay(shot) {
      const rect = shot.rect
      const state = {
        img: shot.img,
        scaleX: shot.scaleX,
        scaleY: shot.scaleY,
        selection: null,
        draftSelection: null,
        replaceSelection: false,
        mode: null,
        anchor: null,
        resize: null,
        shapes: [],
        draftShape: null,
        tool: 'rect',
        color: COLORS[0],
        size: 1,
        text: null,
        busy: false,
        closed: false,
      }

      const root = document.createElement('div')
      root.setAttribute('data-browser-snip-root', '')
      root.setAttribute('data-browser-snip-shapes', '0')
      root.setAttribute('tabindex', '-1')

      const hint = document.createElement('div')
      hint.setAttribute('data-browser-snip-hint', '')
      hint.textContent = t('hintSelect')
      root.appendChild(hint)

      const canvas = document.createElement('canvas')
      canvas.setAttribute('data-browser-snip-canvas', '')
      const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
      canvas.width = Math.max(1, Math.round(rect.width * dpr))
      canvas.height = Math.max(1, Math.round(rect.height * dpr))
      canvas.style.left = rect.left + 'px'
      canvas.style.top = rect.top + 'px'
      canvas.style.width = rect.width + 'px'
      canvas.style.height = rect.height + 'px'
      root.appendChild(canvas)

      const handleEls = {}
      for (const h of HANDLES) {
        const handle = document.createElement('div')
        handle.setAttribute('data-browser-snip-handle', h.id)
        handle.setAttribute('data-handle', h.id)
        handle.style.display = 'none'
        handle.style.cursor = HANDLE_CURSORS[h.id]
        handle.addEventListener('pointerdown', (event) => onHandleDown(event, h.id))
        root.appendChild(handle)
        handleEls[h.id] = handle
      }

      const toolbar = document.createElement('div')
      toolbar.setAttribute('data-browser-snip-toolbar', '')
      toolbar.style.display = 'none'
      const toolBtns = {}
      for (const tool of TOOLS) {
        const label = t(TOOL_LABEL_KEYS[tool])
        const btn = makeButton('dsh-bsnip-btn', ICONS[tool], label, () => {
          commitText()
          state.tool = tool
          syncUi()
        }, { 'data-tool': tool, 'aria-pressed': 'false' })
        toolBtns[tool] = btn
        toolbar.appendChild(btn)
      }
      toolbar.appendChild(makeSeparator())

      const undoBtn = makeButton('dsh-bsnip-btn', ICONS.undo, t('undo'), undoAction, { 'data-action': 'undo' })
      const clearBtn = makeButton('dsh-bsnip-btn', ICONS.clear, t('clear'), clearAction, { 'data-action': 'clear' })
      const reselectBtn = makeButton('dsh-bsnip-btn', ICONS.reselect, t('reselect'), reselectAction, { 'data-action': 'reselect' })
      toolbar.appendChild(undoBtn)
      toolbar.appendChild(clearBtn)
      toolbar.appendChild(reselectBtn)
      toolbar.appendChild(makeSeparator())

      const copyBtn = makeButton('dsh-bsnip-btn', ICONS.copy, t('copy'), () => void copyAction(), { 'data-action': 'copy' })
      const saveBtn = makeButton('dsh-bsnip-btn', ICONS.save, t('save'), () => void saveAction(), { 'data-action': 'save' })
      const cancelBtn = makeButton('dsh-bsnip-btn', ICONS.cancel, t('cancel'), close, { 'data-action': 'cancel' })
      toolbar.appendChild(copyBtn)
      toolbar.appendChild(saveBtn)
      toolbar.appendChild(cancelBtn)

      const insertBtn = document.createElement('button')
      insertBtn.setAttribute('type', 'button')
      insertBtn.className = 'dsh-bsnip-btn dsh-bsnip-action dsh-bsnip-primary'
      insertBtn.setAttribute('data-action', 'insert')
      insertBtn.innerHTML = ICONS.insert + '<span>' + t('insert') + '</span>'
      insertBtn.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        void insertAction()
      })
      toolbar.appendChild(insertBtn)
      root.appendChild(toolbar)

      // Style options pop under whichever tool button is active. Colors belong
      // to strokes/text; mosaic only exposes its block strength.
      const options = document.createElement('div')
      options.setAttribute('data-browser-snip-options', '')
      options.setAttribute('role', 'group')
      options.setAttribute('aria-label', t('optionsLabel'))
      options.style.display = 'none'

      const colorGroup = document.createElement('div')
      colorGroup.className = 'dsh-bsnip-group'
      colorGroup.setAttribute('data-browser-snip-color-group', '')
      const colorLabelEl = document.createElement('span')
      colorLabelEl.className = 'dsh-bsnip-group-label'
      colorLabelEl.textContent = t('colorLabel')
      colorGroup.appendChild(colorLabelEl)
      const colorBtns = {}
      for (const color of COLORS) {
        const btn = document.createElement('button')
        btn.setAttribute('type', 'button')
        btn.className = 'dsh-bsnip-color'
        btn.setAttribute('data-color', color)
        btn.setAttribute('title', t('colorLabel') + ' ' + color)
        btn.setAttribute('aria-label', t('colorLabel') + ' ' + color)
        btn.style.background = color
        btn.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          commitText()
          state.color = color
          syncUi()
        })
        colorBtns[color] = btn
        colorGroup.appendChild(btn)
      }
      options.appendChild(colorGroup)

      const optionsSep = makeSeparator()
      optionsSep.setAttribute('data-browser-snip-options-sep', '')
      options.appendChild(optionsSep)

      const sizeGroup = document.createElement('div')
      sizeGroup.className = 'dsh-bsnip-group'
      sizeGroup.setAttribute('data-browser-snip-size-group', '')
      sizeGroup.style.display = 'flex'
      const sizeLabelEl = document.createElement('span')
      sizeLabelEl.className = 'dsh-bsnip-group-label'
      sizeLabelEl.setAttribute('data-browser-snip-size-label', '')
      sizeLabelEl.textContent = t('strokeLabel')
      sizeGroup.appendChild(sizeLabelEl)
      const sizeBtns = []
      SIZES.forEach((size, index) => {
        const key = size.id === 's' ? 'sizeS' : size.id === 'm' ? 'sizeM' : 'sizeL'
        const dot = document.createElement('span')
        dot.className = 'dsh-bsnip-width-dot'
        dot.style.width = `${5 + index * 4}px`
        dot.style.height = `${5 + index * 4}px`
        const btn = document.createElement('button')
        btn.setAttribute('type', 'button')
        btn.className = 'dsh-bsnip-btn'
        btn.setAttribute('data-size', String(index))
        btn.setAttribute('title', t(key))
        btn.setAttribute('aria-label', t(key))
        btn.appendChild(dot)
        btn.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          commitText()
          state.size = index
          syncUi()
        })
        sizeBtns.push(btn)
        sizeGroup.appendChild(btn)
      })
      options.appendChild(sizeGroup)
      root.appendChild(options)

      document.body.appendChild(root)
      try {
        root.focus({ preventScroll: true })
      } catch {
        try { root.focus() } catch { /* not focusable in tests */ }
      }

      function makeSeparator() {
        const sep = document.createElement('span')
        sep.className = 'dsh-bsnip-sep'
        return sep
      }

      function ctxScaleX() {
        return canvas.width / rect.width
      }

      function ctxScaleY() {
        return canvas.height / rect.height
      }

      function redraw() {
        if (state.closed) return
        const ctx = canvas.getContext('2d')
        if (ctx === null) return
        ctx.setTransform(ctxScaleX(), 0, 0, ctxScaleY(), 0, 0)
        ctx.clearRect(0, 0, rect.width, rect.height)
        ctx.drawImage(state.img, 0, 0, rect.width, rect.height)
        const previewSel = state.draftSelection !== null ? state.draftSelection : state.selection
        if (previewSel !== null && previewSel !== undefined && previewSel.w > 0 && previewSel.h > 0) {
          const sel = previewSel
          ctx.save()
          ctx.fillStyle = 'rgba(0, 0, 0, .45)'
          ctx.fillRect(0, 0, rect.width, sel.y)
          ctx.fillRect(0, sel.y + sel.h, rect.width, Math.max(0, rect.height - sel.y - sel.h))
          ctx.fillRect(0, sel.y, sel.x, sel.h)
          ctx.fillRect(sel.x + sel.w, sel.y, Math.max(0, rect.width - sel.x - sel.w), sel.h)
          ctx.restore()
          if (state.draftSelection === null) {
            ctx.save()
            ctx.beginPath()
            ctx.rect(sel.x, sel.y, sel.w, sel.h)
            ctx.clip()
            for (const shape of state.shapes) drawShape(ctx, shape, state.img, rect)
            if (state.draftShape !== null) drawShape(ctx, state.draftShape, state.img, rect)
            ctx.restore()
          }
          ctx.save()
          ctx.lineWidth = 1.5
          ctx.strokeStyle = '#4c9aff'
          ctx.strokeRect(sel.x + 0.75, sel.y + 0.75, Math.max(0, sel.w - 1.5), Math.max(0, sel.h - 1.5))
          ctx.restore()
        }
      }

      function updateHandles() {
        const show = state.selection !== null && state.draftSelection === null
        for (const h of HANDLES) {
          const handle = handleEls[h.id]
          if (!show) {
            handle.style.display = 'none'
            continue
          }
          const sel = state.selection
          const x = rect.left + sel.x + (h.sx === -1 ? 0 : h.sx === 1 ? sel.w : sel.w / 2)
          const y = rect.top + sel.y + (h.sy === -1 ? 0 : h.sy === 1 ? sel.h : sel.h / 2)
          handle.style.display = 'block'
          handle.style.left = x + 'px'
          handle.style.top = y + 'px'
        }
      }

      function layoutOptions() {
        if (state.selection === null) {
          options.style.display = 'none'
          return
        }
        options.style.display = 'flex'
        const activeBtn = toolBtns[state.tool]
        let btnRect = null
        try {
          btnRect = activeBtn ? activeBtn.getBoundingClientRect() : null
        } catch {
          btnRect = null
        }
        let anchorLeft
        let anchorTop
        let anchorBottom
        if (btnRect !== null && (btnRect.width > 0 || btnRect.height > 0)) {
          anchorLeft = btnRect.left + btnRect.width / 2
          anchorTop = btnRect.top
          anchorBottom = btnRect.bottom
        } else {
          // jsdom / layout-less fallback: derive the button anchor from the
          // toolbar position and the tool button slot width.
          const tbLeft = parseFloat(toolbar.style.left) || 0
          const tbTop = parseFloat(toolbar.style.top) || 0
          const tbHeight = toolbar.offsetHeight || 40
          const idx = Math.max(0, TOOLS.indexOf(state.tool))
          anchorLeft = tbLeft + 8 + idx * 30 + 13
          anchorTop = tbTop
          anchorBottom = tbTop + tbHeight
        }
        const ow = options.offsetWidth || 250
        const oh = options.offsetHeight || 34
        const margin = 8
        const gap = 6
        const left = clamp(anchorLeft - ow / 2, margin, Math.max(margin, window.innerWidth - margin - ow))
        let top = anchorBottom + gap
        if (top + oh > window.innerHeight - margin) {
          const above = anchorTop - gap - oh
          if (above >= margin) top = above
          else top = clamp(anchorBottom + gap, margin, Math.max(margin, window.innerHeight - margin - oh))
        }
        options.style.left = Math.round(left) + 'px'
        options.style.top = Math.round(top) + 'px'
      }

      function layoutToolbar() {
        if (state.selection === null) {
          toolbar.style.display = 'none'
          options.style.display = 'none'
          return
        }
        toolbar.style.display = 'flex'
        const tw = toolbar.offsetWidth || 640
        const th = toolbar.offsetHeight || 40
        const sel = state.selection
        const leftEdge = rect.left + sel.x
        const topEdge = rect.top + sel.y
        const rightEdge = rect.left + sel.x + sel.w
        const bottomEdge = rect.top + sel.y + sel.h
        const margin = 8
        const gap = 10
        let top
        if (bottomEdge + gap + th <= window.innerHeight - margin) top = bottomEdge + gap
        else if (topEdge - gap - th >= margin) top = topEdge - gap - th
        else top = clamp(bottomEdge - th - gap, margin, Math.max(margin, window.innerHeight - margin - th))
        const left = clamp(leftEdge, margin, Math.max(margin, window.innerWidth - margin - tw))
        toolbar.style.left = Math.round(left) + 'px'
        toolbar.style.top = Math.round(top) + 'px'
        layoutOptions()
      }

      function syncUi() {
        if (state.closed) return
        root.setAttribute('data-browser-snip-shapes', String(state.shapes.length))
        const hasSel = state.selection !== null
        const isMosaic = state.tool === 'mosaic'
        toolbar.style.display = hasSel ? 'flex' : 'none'
        options.style.display = hasSel ? 'flex' : 'none'
        options.setAttribute('data-for', state.tool)
        hint.style.display = hasSel ? 'none' : ''
        for (const tool of TOOLS) {
          const btn = toolBtns[tool]
          const active = state.tool === tool
          btn.setAttribute('data-active', active ? 'true' : 'false')
          btn.setAttribute('aria-pressed', active ? 'true' : 'false')
        }
        colorGroup.style.display = isMosaic ? 'none' : 'flex'
        sizeGroup.style.display = 'flex'
        optionsSep.style.display = isMosaic ? 'none' : ''
        sizeLabelEl.textContent = t(isMosaic ? 'mosaicLabel' : state.tool === 'text' ? 'fontLabel' : 'strokeLabel')
        for (const color of COLORS) {
          colorBtns[color].setAttribute('data-active', state.color === color ? 'true' : 'false')
        }
        sizeBtns.forEach((btn, index) => {
          btn.setAttribute('data-active', state.size === index ? 'true' : 'false')
        })
        undoBtn.disabled = state.shapes.length === 0 || state.busy
        clearBtn.disabled = state.shapes.length === 0 || state.busy
        reselectBtn.disabled = !hasSel || state.busy
        copyBtn.disabled = !hasSel || state.busy
        saveBtn.disabled = !hasSel || state.busy
        insertBtn.disabled = !hasSel || state.busy
        updateHandles()
        if (hasSel) layoutToolbar()
      }

      function framePoint(event) {
        return {
          x: clamp(event.clientX - rect.left, 0, rect.width),
          y: clamp(event.clientY - rect.top, 0, rect.height),
        }
      }

      function selectionPoint(event) {
        const pt = framePoint(event)
        const sel = state.selection
        if (sel === null) return pt
        return {
          x: clamp(pt.x, sel.x, sel.x + sel.w),
          y: clamp(pt.y, sel.y, sel.y + sel.h),
        }
      }

      function startShape(pt) {
        const size = SIZES[state.size]
        if (state.tool === 'pen') {
          return { type: 'pen', points: [{ x: pt.x, y: pt.y }], color: state.color, stroke: size.stroke, font: size.font }
        }
        return {
          type: state.tool,
          x1: pt.x,
          y1: pt.y,
          x2: pt.x,
          y2: pt.y,
          color: state.color,
          stroke: size.stroke,
          font: size.font,
        }
      }

      function onCanvasPointerDown(event) {
        if (state.closed) return
        if (event.button !== undefined && event.button !== 0) return
        event.preventDefault()
        if (state.text !== null) commitText()
        const pt = framePoint(event)
        if (state.selection === null) {
          state.mode = 'selecting'
          state.anchor = pt
          state.replaceSelection = false
          state.draftSelection = { x: pt.x, y: pt.y, w: 0, h: 0 }
          redraw()
          return
        }
        if (!pointInRect(pt, state.selection)) {
          state.mode = 'selecting'
          state.anchor = pt
          state.replaceSelection = true
          state.draftSelection = { x: pt.x, y: pt.y, w: 0, h: 0 }
          redraw()
          return
        }
        if (state.tool === 'text') {
          startText(pt)
          return
        }
        state.mode = 'drawing'
        state.anchor = pt
        state.draftShape = startShape(pt)
        redraw()
      }

      function onHandleDown(event, edge) {
        if (state.closed) return
        if (event.button !== undefined && event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        if (state.text !== null) commitText()
        if (state.selection === null) return
        state.mode = 'resizing'
        state.resize = {
          edge,
          orig: { x: state.selection.x, y: state.selection.y, w: state.selection.w, h: state.selection.h },
        }
      }

      function onWindowPointerMove(event) {
        if (state.closed) return
        if (state.mode === 'selecting') {
          const pt = framePoint(event)
          state.draftSelection = rectBetween(state.anchor, pt)
          redraw()
        } else if (state.mode === 'drawing') {
          if (state.selection === null || state.draftShape === null) return
          const pt = selectionPoint(event)
          if (state.draftShape.type === 'pen') {
            const pts = state.draftShape.points
            const last = pts[pts.length - 1]
            if (last === undefined || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
              pts.push(pt)
              redraw()
            }
          } else {
            state.draftShape.x2 = pt.x
            state.draftShape.y2 = pt.y
            redraw()
          }
        } else if (state.mode === 'resizing') {
          const r = state.resize
          if (r === null) return
          const pt = framePoint(event)
          state.selection = resizeRect(r.orig, r.edge, pt, rect.width, rect.height)
          updateHandles()
          layoutToolbar()
          redraw()
        }
      }

      function onWindowPointerUp() {
        if (state.closed) return
        if (state.mode === 'selecting') {
          const draft = state.draftSelection
          const replacing = state.replaceSelection
          state.mode = null
          state.anchor = null
          state.replaceSelection = false
          state.draftSelection = null
          if (draft !== null && draft.w >= 8 && draft.h >= 8) {
            state.selection = draft
            if (replacing) state.shapes = []
          }
          syncUi()
          redraw()
        } else if (state.mode === 'drawing') {
          const draft = state.draftShape
          state.mode = null
          state.anchor = null
          state.draftShape = null
          if (isMeaningfulShape(draft)) state.shapes.push(draft)
          syncUi()
          redraw()
        } else if (state.mode === 'resizing') {
          state.mode = null
          state.resize = null
          syncUi()
          redraw()
        }
      }

      function startText(pt) {
        const input = document.createElement('input')
        input.setAttribute('type', 'text')
        input.setAttribute('data-browser-snip-text', '')
        input.setAttribute('placeholder', t('textPlaceholder'))
        input.setAttribute('aria-label', t('textPlaceholder'))
        const size = SIZES[state.size]
        input.style.borderColor = state.color
        input.style.left = Math.min(rect.left + pt.x, Math.max(8, window.innerWidth - 216)) + 'px'
        input.style.top = clamp(rect.top + pt.y, 8, Math.max(8, window.innerHeight - 40)) + 'px'
        const current = {
          x: pt.x,
          y: pt.y,
          color: state.color,
          stroke: size.stroke,
          font: size.font,
          input,
        }
        state.text = current
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            cancelText()
          } else if (event.key === 'Enter') {
            if (event.isComposing || event.keyCode === 229) return
            event.preventDefault()
            event.stopPropagation()
            commitText()
          }
        })
        input.addEventListener('blur', () => {
          if (state.text === current) commitText()
        })
        root.appendChild(input)
        try {
          input.focus({ preventScroll: true })
        } catch {
          try { input.focus() } catch { /* ignore */ }
        }
      }

      function commitText() {
        const current = state.text
        if (current === null) return
        state.text = null
        const input = current.input
        const value = input && typeof input.value === 'string' ? input.value.trim() : ''
        if (input && input.parentNode !== null) input.remove()
        if (state.closed) return
        if (value !== '') {
          state.shapes.push({
            type: 'text',
            x: current.x,
            y: current.y,
            text: value,
            color: current.color,
            stroke: current.stroke,
            font: current.font,
          })
          syncUi()
          redraw()
        }
      }

      function cancelText() {
        const current = state.text
        if (current === null) return
        state.text = null
        if (current.input && current.input.parentNode !== null) current.input.remove()
      }

      function undoAction() {
        if (state.busy) return
        if (state.text !== null) commitText()
        if (state.shapes.length === 0) return
        state.shapes.pop()
        syncUi()
        redraw()
      }

      function clearAction() {
        if (state.busy) return
        if (state.text !== null) cancelText()
        state.shapes = []
        syncUi()
        redraw()
      }

      function reselectAction() {
        if (state.busy) return
        if (state.text !== null) cancelText()
        state.selection = null
        state.draftSelection = null
        state.draftShape = null
        state.mode = null
        state.anchor = null
        state.resize = null
        state.shapes = []
        syncUi()
        redraw()
      }

      function renderOutputCanvas() {
        const sel = state.selection
        if (sel === null) return null
        const outW = Math.max(1, Math.round(sel.w * state.scaleX))
        const outH = Math.max(1, Math.round(sel.h * state.scaleY))
        const out = document.createElement('canvas')
        out.width = outW
        out.height = outH
        const ctx = out.getContext('2d')
        if (ctx === null) return null
        ctx.drawImage(
          state.img,
          sel.x * state.scaleX,
          sel.y * state.scaleY,
          sel.w * state.scaleX,
          sel.h * state.scaleY,
          0,
          0,
          outW,
          outH
        )
        ctx.save()
        ctx.translate(-sel.x * state.scaleX, -sel.y * state.scaleY)
        ctx.scale(state.scaleX, state.scaleY)
        ctx.beginPath()
        ctx.rect(sel.x, sel.y, sel.w, sel.h)
        ctx.clip()
        for (const shape of state.shapes) drawShape(ctx, shape, state.img, rect)
        ctx.restore()
        return out
      }

      async function insertAction() {
        if (state.busy || state.selection === null) return
        if (state.text !== null) commitText()
        const out = renderOutputCanvas()
        if (out === null) {
          showToast(t('attachFailed'))
          return
        }
        state.busy = true
        syncUi()
        try {
          const blob = await canvasToBlob(out)
          if (typeof File !== 'function') throw new Error('no-file')
          const file = new File([blob], makeFileName(), { type: 'image/png' })
          await attachViaBridge(file)
          close()
          showToast(t('attached'))
        } catch (error) {
          console.error('[dsh-browser-snip] insert failed', error)
          showToast(t('attachFailed'))
        } finally {
          state.busy = false
          if (!state.closed) syncUi()
        }
      }

      async function copyAction() {
        if (state.busy || state.selection === null) return
        if (state.text !== null) commitText()
        const out = renderOutputCanvas()
        if (out === null) return
        state.busy = true
        syncUi()
        try {
          const blob = await canvasToBlob(out)
          if (typeof ClipboardItem !== 'function' || !navigator.clipboard || typeof navigator.clipboard.write !== 'function') {
            throw new Error('clipboard-unavailable')
          }
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
          close()
          showToast(t('copied'))
        } catch (error) {
          console.error('[dsh-browser-snip] copy failed', error)
          showToast(t('copyFailed'))
        } finally {
          state.busy = false
          if (!state.closed) syncUi()
        }
      }

      async function saveAction() {
        if (state.busy || state.selection === null) return
        if (state.text !== null) commitText()
        const out = renderOutputCanvas()
        if (out === null) return
        state.busy = true
        syncUi()
        try {
          const blob = await canvasToBlob(out)
          const result = await saveBlobThroughHost(blob, makeFileName())
          if (result === 'cancelled') return
          close()
          showToast(t('saved'))
        } catch (error) {
          console.error('[dsh-browser-snip] save failed', error)
          showToast(t('saveFailed'))
        } finally {
          state.busy = false
          if (!state.closed) syncUi()
        }
      }

      function onKeyDown(event) {
        if (state.closed) return
        if (state.text !== null) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation()
          close()
          return
        }
        if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z') {
          event.preventDefault()
          event.stopPropagation()
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation()
          undoAction()
          return
        }
        if (event.key === 'Enter') {
          if (event.isComposing) return
          const active = document.activeElement
          if (active && (active.tagName === 'BUTTON' || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return
          if (state.selection !== null) {
            event.preventDefault()
            event.stopPropagation()
            void insertAction()
          }
        }
      }

      function close() {
        if (state.closed) return
        state.closed = true
        if (state.text !== null) cancelText()
        canvas.removeEventListener('pointerdown', onCanvasPointerDown)
        window.removeEventListener('pointermove', onWindowPointerMove)
        window.removeEventListener('pointerup', onWindowPointerUp)
        window.removeEventListener('pointercancel', onWindowPointerUp)
        window.removeEventListener('keydown', onKeyDown, true)
        root.remove()
        if (activeOverlay === session) activeOverlay = null
      }

      canvas.addEventListener('pointerdown', onCanvasPointerDown)
      window.addEventListener('pointermove', onWindowPointerMove)
      window.addEventListener('pointerup', onWindowPointerUp)
      window.addEventListener('pointercancel', onWindowPointerUp)
      window.addEventListener('keydown', onKeyDown, true)

      syncUi()
      redraw()

      const session = { close, root }
      return session
    }

    // ───────────────────────── cordis entry ─────────────────────────

    function apply(ctx) {
      pluginCtx = ctx
      try {
        const bound = ctx.locale && typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : null
        if (typeof bound === 'function') translate = bound
      } catch {
        translate = (key) => key
      }
      if (ctx.locale && typeof ctx.locale.register === 'function') {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'browser-snip: dictionaries')
      }
      const style = installStyle()

      // The sidebar browser has no action slot; borrow the active session's
      // composer services through the session header utilities slot.
      if (ctx.slots && typeof ctx.slots.inject === 'function' && typeof ctx.slots.register === 'function') {
        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'browser-snip-bridge',
          order: 25,
          locale: NS,
          inject: (sessionId) => {
            const scope = ctx.sessions && typeof ctx.sessions.scope === 'function' ? ctx.sessions.scope(sessionId) : undefined
            const conversation = scope && typeof scope.get === 'function' ? scope.get('conversation') : undefined
            return {
              sessionId,
              createDrafts: (files) => {
                if (conversation === undefined) throw new Error('conversation unavailable')
                return conversation.createDrafts(sessionId, files, true).map((draft) => draft.id)
              },
            }
          },
        }, SnipBridge))
      }

      let scheduled = false
      let scanTimer = 0
      const scheduleScan = () => {
        if (scheduled) return
        scheduled = true
        const run = () => {
          scheduled = false
          if (style.isConnected) mountTriggers()
        }
        if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(run)
        else scanTimer = window.setTimeout(run, 0)
      }

      const observer = new MutationObserver(scheduleScan)
      if (document.body) observer.observe(document.body, { childList: true, subtree: true })
      mountTriggers()

      let localeUnsubscribe = null
      try {
        if (ctx.locale && typeof ctx.locale.subscribe === 'function') {
          localeUnsubscribe = ctx.locale.subscribe(() => {
            for (const trigger of document.querySelectorAll('[data-browser-snip-trigger]')) {
              trigger.setAttribute('aria-label', t('trigger'))
              trigger.setAttribute('title', t('trigger'))
            }
          })
        }
      } catch {
        localeUnsubscribe = null
      }

      return () => {
        observer.disconnect()
        if (scanTimer !== 0) window.clearTimeout(scanTimer)
        if (toastTimer !== 0) window.clearTimeout(toastTimer)
        if (toastEl !== null) toastEl.remove()
        if (typeof localeUnsubscribe === 'function') {
          try { localeUnsubscribe() } catch { /* already released */ }
        }
        if (activeOverlay !== null) activeOverlay.close()
        for (const trigger of document.querySelectorAll('[data-browser-snip-trigger]')) trigger.remove()
        if (bridge !== null) bridge = null
        // Keep window[BRIDGE_KEY] while the mounted React bridge still owns
        // it; its own effect cleanup removes the shared slot when unmounting.
        if (pluginCtx === ctx) pluginCtx = null
        if (style.isConnected) style.remove()
      }
    }

    exports.apply = apply
    exports.inject = ['slots', 'locale', 'sessions']
    exports.name = 'dsh-browser-snip'
    return module.exports
  },
})