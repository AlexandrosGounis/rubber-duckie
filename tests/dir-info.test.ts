import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { dirInfo, ensureDir } from '../src/main/dir-info'

describe('dirInfo', () => {
  let base: string

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'dir-info-'))
    mkdirSync(join(base, 'projects'))
    mkdirSync(join(base, 'project-x'))
    mkdirSync(join(base, 'docs'))
    mkdirSync(join(base, '.hidden'))
    writeFileSync(join(base, 'proj.txt'), 'not a directory')
  })

  afterEach(() => {
    rmSync(base, { recursive: true, force: true })
  })

  it('reports existence of a directory', () => {
    expect(dirInfo(join(base, 'projects')).exists).toBe(true)
    expect(dirInfo(join(base, 'nope')).exists).toBe(false)
    expect(dirInfo(join(base, 'proj.txt')).exists).toBe(false)
  })

  it('suggests sibling directories matching the typed prefix', () => {
    const { suggestions } = dirInfo(join(base, 'proj'))
    expect(suggestions).toEqual([join(base, 'project-x'), join(base, 'projects')])
  })

  it('lists children when the path ends with a slash', () => {
    const { suggestions } = dirInfo(join(base, 'projects') + '/')
    expect(suggestions).toEqual([])
    const { suggestions: rootChildren } = dirInfo(base + '/')
    expect(rootChildren).toEqual([
      join(base, 'docs'),
      join(base, 'project-x'),
      join(base, 'projects')
    ])
  })

  it('hides dotfolders unless the prefix asks for them', () => {
    expect(dirInfo(base + '/').suggestions).not.toContain(join(base, '.hidden'))
    expect(dirInfo(join(base, '.hi')).suggestions).toContain(join(base, '.hidden'))
  })

  it('excludes the exact match from suggestions', () => {
    expect(dirInfo(join(base, 'projects')).suggestions).not.toContain(join(base, 'projects'))
  })
})

describe('ensureDir', () => {
  it('creates missing directories recursively', () => {
    const base = mkdtempSync(join(tmpdir(), 'ensure-dir-'))
    const target = join(base, 'a', 'b', 'c')
    expect(ensureDir(target)).toBe(true)
    expect(existsSync(target)).toBe(true)
    rmSync(base, { recursive: true, force: true })
  })

  it('rejects empty paths', () => {
    expect(ensureDir('')).toBe(false)
  })
})
