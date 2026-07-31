const PRUNE_INTERVAL_MS = 3_600_000

/** Per-agent occurrence timers plus the hourly skipped-occurrence prune tick. */
export class OccurrenceTimers {
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private pending = new Map<string, number>()
  private pruneTimer: ReturnType<typeof setTimeout> | null = null

  constructor(prune: () => void) {
    const tick = (): void => {
      prune()
      this.pruneTimer = setTimeout(tick, PRUNE_INTERVAL_MS)
    }
    this.pruneTimer = setTimeout(tick, PRUNE_INTERVAL_MS)
  }

  arm(id: string, at: number, now: number, fire: () => void): void {
    this.pending.set(id, at)
    this.timers.set(id, setTimeout(fire, Math.max(0, at - now)))
  }

  pendingAt(id: string): number | undefined {
    return this.pending.get(id)
  }

  clear(id: string): void {
    const timer = this.timers.get(id)
    if (timer) {
      clearTimeout(timer)
      this.timers.delete(id)
    }
    this.pending.delete(id)
  }

  stopAll(): void {
    for (const id of this.timers.keys()) this.clear(id)
    this.pending.clear()
    if (this.pruneTimer) {
      clearTimeout(this.pruneTimer)
      this.pruneTimer = null
    }
  }
}
