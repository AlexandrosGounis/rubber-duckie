import { useMemo } from 'react'
import './run-report.css'

interface ScoreCircleProps {
  /** 0–10 integer. */
  score: number
  /** Pixel size of the square stage. */
  size?: number
}

/**
 * A teacher's red-ink grade: the score scrawled in a marker face with a
 * wobbly hand-drawn circle looped almost twice around it. The loop is a
 * single SVG path that draws itself on mount (stroke-dashoffset animation),
 * like watching someone circle the grade.
 *
 * The wobble is generated deterministically from the score so a given run
 * always renders the same scribble, but different scores look freshly
 * hand-drawn rather than stamped.
 */
export function ScoreCircle({ score, size = 84 }: ScoreCircleProps): React.JSX.Element {
  const path = useMemo(() => scribblePath(score), [score])

  return (
    <div
      className="score-circle"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Confidence score ${score} out of 10`}
    >
      <span className="score-circle-value">
        {score}
        <span className="score-circle-denominator">/10</span>
      </span>
      <svg className="score-circle-ink" viewBox="0 0 100 100" aria-hidden="true">
        <path
          d={path}
          pathLength={100}
          fill="none"
          stroke="#e5483c"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  )
}

/**
 * Build an open spiral of ~1.8 turns around the center with per-point jitter.
 * Plain trig + a tiny seeded PRNG — no drawing library needed.
 */
function scribblePath(seed: number): string {
  // Mulberry32 — cheap deterministic PRNG so renders are stable.
  let s = (seed + 1) * 0x9e3779b9
  const rand = (): number => {
    s |= 0
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  const cx = 50
  const cy = 51
  const turns = 1.82
  const steps = 26
  const startAngle = -Math.PI / 3 + rand() * 0.5

  const pts: Array<[number, number]> = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const angle = startAngle + t * turns * 2 * Math.PI
    // Slight ellipse, radius drifting outward on the second lap so the
    // loops don't sit exactly on top of each other.
    const rx = 38 + t * 5 + (rand() - 0.5) * 3.4
    const ry = 32 + t * 4 + (rand() - 0.5) * 3.4
    pts.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry])
  }

  // Catmull-Rom → cubic bezier for a smooth ink line through the jittered points.
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
  }
  return d
}
