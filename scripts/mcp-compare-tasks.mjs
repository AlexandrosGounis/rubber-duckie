/* eslint-disable @typescript-eslint/explicit-function-return-type */
// Tasks for scripts/mcp-compare.mjs. Answers are looked up independently, and
// neither can be recalled from training or read from the model's own prompt.
import { execFileSync } from 'child_process'
import { createRequire } from 'module'

const { mac } = createRequire(import.meta.url)('../out/mcp/native.js')
const sh = (cmd, ...args) => execFileSync(cmd, args).toString().trim()
const chromeUrl = () => mac.captureApp('Google Chrome').url ?? ''
const WIKI =
  'https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=timestamp&format=json&titles=Rubber_duck_debugging'

// Only ever closes the tab the run just left in front.
async function closeTab(site) {
  if (!site.test(chromeUrl())) return 'its tab is not in front'
  mac.activateApp('Google Chrome')
  await new Promise((r) => setTimeout(r, 700))
  if (mac.frontmostApp() !== 'Google Chrome' || !site.test(chromeUrl()))
    return 'chrome not in front, tab left open'
  mac.pressKey('w', ['cmd'])
  return 'closed tab'
}

export const tasks = {
  web: {
    arms: ['duckie', 'pixels', 'browser-use'],
    task: 'In Google Chrome, open a new tab, go to en.wikipedia.org, search for "Rubber duck debugging", open that article, and tell me the date the page says it was last edited (at the bottom of the page).',
    async expected() {
      const res = await fetch(WIKI, { headers: { 'user-agent': 'mcp-compare/1.0' } })
      const page = Object.values((await res.json()).query.pages)[0]
      const d = new Date(page.revisions[0].timestamp)
      const month = d.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
      return [String(d.getUTCDate()), month, String(d.getUTCFullYear())]
    },
    cleanup: () => closeTab(/wikipedia\.org/)
  },
  list: {
    arms: ['duckie', 'pixels', 'browser-use'],
    task: 'In Google Chrome, open a new tab, go to news.ycombinator.com, find the story on the front page that has the most comments right now, open its comments page, and tell me the story title and the username of who posted it.',
    async expected() {
      const html = await (await fetch('https://news.ycombinator.com/')).text()
      const stories = html.split('class="athing').slice(1)
      const read = (s) => ({
        title: /class="titleline"><a[^>]*>([^<]+)/.exec(s)?.[1] ?? '',
        user: /href="user\?id=([^"]+)/.exec(s)?.[1],
        comments: Number(/>(\d+)&nbsp;comments?</.exec(s)?.[1] ?? 0)
      })
      const top = stories.map(read).sort((a, b) => b.comments - a.comments)[0]
      // Quotes and dashes vary between answers; one long word is enough.
      const words = top.title.match(/[A-Za-z0-9]+/g).sort((a, b) => b.length - a.length)
      return [top.user, words[0]]
    },
    cleanup: () => closeTab(/news\.ycombinator\.com/)
  },
  native: {
    arms: ['duckie', 'pixels'],
    task: 'Open System Settings, go to General → About, and tell me the chip and the amount of memory shown there. Change nothing.',
    expected: async () => [
      sh('sysctl', '-n', 'machdep.cpu.brand_string').replace(/^Apple /, ''),
      `${Number(sh('sysctl', '-n', 'hw.memsize')) / 2 ** 30}`
    ],
    async cleanup() {
      if (process.env.KEEP_SETTINGS) return 'left open'
      try {
        sh('killall', 'System Settings')
      } catch {
        return 'was not running'
      }
      return 'quit System Settings'
    }
  }
}
