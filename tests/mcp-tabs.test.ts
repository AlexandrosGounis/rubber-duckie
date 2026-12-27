import { beforeEach, describe, expect, it, vi } from 'vitest'

interface Chrome {
  tabs: string[]
  at: number
  keys: string[]
  app: string
  opened: string[]
}

const chrome = vi.hoisted(
  (): Chrome => ({ tabs: [], at: 0, keys: [], app: 'Google Chrome', opened: [] })
)
vi.mock('child_process', () => ({
  execFile: (_: string, args: string[]) => {
    chrome.opened = args
    chrome.at = chrome.tabs.push(args.at(-1) ?? '') - 1
  }
}))
vi.mock('../mcp/native', () => ({
  mac: {
    capture: () => ({
      frontmostApp: chrome.app,
      url: chrome.tabs[chrome.at],
      elements: chrome.tabs.map((_, i) => ({
        role: 'AXRadioButton',
        name: 'Same title',
        value: String(i === chrome.at)
      }))
    }),
    pressKey: (k: string) => {
      chrome.keys.push(k)
      chrome.at = Math.min(Number(k), chrome.tabs.length) - 1
    }
  }
}))

import { mac } from '../mcp/native'
import { noteTab, openUrl } from '../mcp/tabs'

describe('opening urls', () => {
  const visit = async (url: string): Promise<void> => {
    await openUrl(url)
    noteTab(mac.capture())
  }
  beforeEach(() => Object.assign(chrome, { tabs: ['https://user.test/'], at: 0, keys: [] }))

  it('goes back to a tab it opened instead of opening it again', async () => {
    await visit('https://a.test/11?x=1')
    await visit('https://a.test/15?x=1')
    await visit('https://a.test/11?x=1')
    expect(chrome.tabs).toHaveLength(3)
    expect(chrome.tabs[chrome.at]).toBe('https://a.test/11?x=1')
  })

  it('opens it again when the tab is no longer where it was', async () => {
    await visit('https://b.test/1')
    await visit('https://b.test/2')
    chrome.tabs.splice(1, 1)
    await visit('https://b.test/1')
    expect(chrome.tabs).toEqual(['https://user.test/', 'https://b.test/2', 'https://b.test/1'])
  })

  it('uses the browser that is in front at that moment', async () => {
    chrome.app = 'Safari'
    await openUrl('https://c.test/')
    expect(chrome.opened).toEqual(['-a', 'Safari', 'https://c.test/'])
  })
})
