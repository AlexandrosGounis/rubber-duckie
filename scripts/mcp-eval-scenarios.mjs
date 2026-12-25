/* eslint-disable @typescript-eslint/explicit-function-return-type */
// Scenarios for scripts/mcp-eval.mjs. Each one returns a task for the model
// and a verify() that checks the REAL outcome, not just what the model says.
import { execFileSync } from 'child_process'
import { existsSync, writeFileSync } from 'fs'
import { createRequire } from 'module'
import { join } from 'path'
import { fileURLToPath } from 'url'

const require = createRequire(import.meta.url)
const mac = require(
  fileURLToPath(new URL('../native/build/Release/mac_input.node', import.meta.url))
)
const appState = (name) => JSON.parse(mac.captureApp(name, 400, 24))

// The button and the number exist only as canvas pixels — nothing for the
// accessibility tree to report, so this one can't pass without a screenshot.
const canvasPage = (bx, by, code) => `<!doctype html><title>canvas test</title>
<body style="margin:0;background:#fff"><canvas id="c" width="900" height="500"></canvas><script>
const g = document.getElementById('c').getContext('2d')
g.fillStyle = '#1a9c3c'; g.fillRect(${bx}, ${by}, 180, 70)
g.fillStyle = '#fff'; g.font = '28px sans-serif'; g.fillText('CLICK ME', ${bx + 20}, ${by + 45})
document.getElementById('c').addEventListener('click', (e) => {
  if (e.offsetX < ${bx} || e.offsetX > ${bx + 180} || e.offsetY < ${by} || e.offsetY > ${by + 70}) return
  g.clearRect(0, 0, 900, 500); g.fillStyle = '#000'; g.font = '90px sans-serif'
  g.fillText('${code}', 300, 280); document.title = 'canvas clicked'
})
</script>`

// A handle that only moves under real mouse-drag events, and a code that
// appears once it is dropped inside the target box.
const dragPage = (code) => `<!doctype html><title>drag test</title>
<body style="margin:0;font:20px sans-serif">
<div id="t" role="group" aria-label="drop zone" style="position:absolute;left:600px;top:200px;width:220px;height:220px;border:3px dashed #888"></div>
<button id="h" aria-label="drag handle" style="position:absolute;left:80px;top:260px;width:90px;height:90px;background:#f5c518;border:0"></button>
<p id="o" style="position:absolute;left:80px;top:40px">Drag the handle into the drop zone.</p><script>
const h = document.getElementById('h'); let on = false, ox = 0, oy = 0
h.addEventListener('mousedown', (e) => { on = true; ox = e.clientX - h.offsetLeft; oy = e.clientY - h.offsetTop })
addEventListener('mousemove', (e) => { if (on) { h.style.left = e.clientX - ox + 'px'; h.style.top = e.clientY - oy + 'px' } })
addEventListener('mouseup', () => {
  if (!on) return; on = false
  const x = h.offsetLeft + 45, y = h.offsetTop + 45
  if (x > 600 && x < 820 && y > 200 && y < 420) { document.getElementById('o').textContent = 'Dropped. Code ${code}'; document.title = 'drag done' }
})
</script>`

export const scenarios = [
  {
    id: 'textedit',
    setup: ({ nonce }) => ({
      task: `Open TextEdit, make a new blank document, and type exactly: duckie-${nonce} works. Do not save it. Confirm from the screen state that the text is in the document.`,
      verify: () =>
        appState('TextEdit').elements?.some((e) =>
          `${e.value ?? ''}${e.name ?? ''}`.includes(`duckie-${nonce} works`)
        ) || 'text not found in any TextEdit document'
    })
  },
  {
    id: 'settings',
    setup: () => {
      const version = execFileSync('sw_vers', ['-productVersion']).toString().trim()
      return {
        task: 'Open System Settings, go to General → About, and tell me the exact macOS version number shown there. Change nothing.',
        verify: (answer) => answer.includes(version) || `answer lacks ${version}`
      }
    }
  },
  {
    id: 'browser',
    setup: () => ({
      task: 'In Safari, go to en.wikipedia.org, search for "Rubber duck debugging", open that article, and tell me in one sentence what the technique is according to the article.',
      verify: (answer) => {
        // A long article can leave the capture without a url (the walk runs
        // out of budget before the web area), so ask again, then ask Safari.
        let url = ''
        for (let i = 0; i < 3 && !url; i++) {
          if (i) execFileSync('sleep', ['1'])
          url = appState('Safari').url ?? ''
        }
        if (!url) {
          try {
            const script = 'tell application "Safari" to get URL of front document'
            url = execFileSync('osascript', ['-e', script], { timeout: 5000 }).toString().trim()
          } catch {
            // no Automation permission: keep the empty url and fail honestly
          }
        }
        if (!/Rubber_duck_debugging/i.test(url)) return `Safari is on ${url || 'no page'}`
        return /duck/i.test(answer) || 'answer does not describe the technique'
      }
    })
  },
  {
    id: 'finder',
    setup: ({ dir, nonce }) => ({
      task: `In Finder, go to the folder ${dir} (Go to Folder: Cmd+Shift+G) and create a new folder inside it named duckie-${nonce}.`,
      verify: () => existsSync(join(dir, `duckie-${nonce}`)) || 'folder was not created'
    })
  },
  {
    id: 'canvas',
    setup: ({ dir, nonce }) => {
      const bx = 60 + Math.floor(Math.random() * 600)
      const by = 60 + Math.floor(Math.random() * 300)
      const file = join(dir, 'canvas.html')
      writeFileSync(file, canvasPage(bx, by, nonce))
      return {
        task: `In Safari, open file://${file} . The page draws a green button. Click it, then tell me the 4-digit number that appears.`,
        verify: (answer) => answer.includes(nonce) || `answer lacks ${nonce}`
      }
    }
  },
  {
    id: 'drag',
    setup: ({ dir, nonce }) => {
      const file = join(dir, 'drag.html')
      writeFileSync(file, dragPage(nonce))
      return {
        task: `In Safari, open file://${file} . Drag the yellow handle into the drop zone, then tell me the 4-digit code the page shows.`,
        verify: (answer) => answer.includes(nonce) || `answer lacks ${nonce}`
      }
    }
  }
]
