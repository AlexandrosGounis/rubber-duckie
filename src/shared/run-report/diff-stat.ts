/**
 * One line of `git diff --stat` output, e.g. `src/foo.ts | 12 +++++---`.
 * The trailing summary line (`N files changed, ...`) is skipped.
 */
export interface DiffStatEntry {
  path: string
  insertions: number
  deletions: number
}

export function parseDiffStat(stat: string): DiffStatEntry[] {
  const out: DiffStatEntry[] = []
  for (const raw of stat.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    if (/^\d+\s+files?\s+changed/.test(line)) continue
    const m = line.match(/^(.+?)\s+\|\s+(\d+|Bin)\s+(.*)$/)
    if (!m) continue
    const path = m[1].trim()
    if (m[2] === 'Bin') {
      out.push({ path, insertions: 0, deletions: 0 })
      continue
    }
    const marks = m[3]
    const insertions = (marks.match(/\+/g) || []).length
    const deletions = (marks.match(/-/g) || []).length
    out.push({ path, insertions, deletions })
  }
  return out
}
