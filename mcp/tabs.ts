// Opens urls, and finds the way back to the ones already open. Browsers show
// only titles on their tabs, so the position is remembered and then checked.
import { execFile } from 'child_process'
import { mac, type UISnapshot } from './native'
import { isBrowser, sleep } from './settle'

const opened = new Map<string, { index: number; page: string }>()
let latest: string | undefined

const pageOf = (url = ''): string => url.replace(/^https?:\/\//, '').replace(/[?#].*$/, '')
const selectedTab = (snap: UISnapshot): number =>
  snap.elements
    .filter((e) => e.role === 'AXRadioButton' && !e.web)
    .findIndex((e) => /^(1|true)$/.test(e.value ?? ''))

/** Call once the page has settled: only then is its address final. */
export function noteTab(snap?: UISnapshot): void {
  if (!latest || !snap?.url || !isBrowser(snap)) return
  const index = selectedTab(snap)
  if (index >= 0) opened.set(latest, { index, page: pageOf(snap.url) })
  latest = undefined
}

async function backTo(url: string): Promise<boolean> {
  const tab = opened.get(url)
  const front = mac.capture()
  // Cmd+1 to Cmd+8 are tabs in every browser; Cmd+9 is the last one.
  if (!tab || tab.index > 7 || !isBrowser(front)) return false
  if (selectedTab(front) !== tab.index) {
    mac.pressKey(String(tab.index + 1), ['cmd'])
    await sleep(250)
  }
  if (pageOf(mac.capture().url) === tab.page) return true
  opened.delete(url)
  return false
}

// A new tab in the browser in use, or in the default one. Quicker than typing
// the address, and it never replaces a page the user had open.
export async function openUrl(url: string): Promise<void> {
  if (await backTo(url)) return
  latest = url
  // Asked now, not remembered: the step before may just have opened a browser.
  const front = mac.capture()
  const app = isBrowser(front) ? ['-a', front.frontmostApp] : []
  execFile('/usr/bin/open', [...app, url], () => {})
}
