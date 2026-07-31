import { setOverlayStatus } from './overlay'

// What the user sees while Duckie works: a rotating deck of nonsense, not
// steps or reasoning. The real trace still streams to the diagnostics log.
const DUCK_PHRASES = [
  "Sometimes I wish I wasn't a duck…",
  'Did you drink enough water today?',
  "Quack. That's duck for 'working on it'.",
  'Waddling through the internet…',
  'Doing computer things, beak first.',
  'This would be slower with webbed feet.',
  "Don't worry, I've done this dozens of times. Once.",
  "Rubber? I prefer 'water-resistant'.",
  'Shhh… I’m hunting bargains.',
  'Flapping wings, clicking things.',
  'Two clicks ahead of you.',
  'Paddling calmly. Furiously, underneath.',
  'Beak down, tail up — that’s focus.',
  'Imagine a duck typing. Now stop — it’s me.',
  'Stretch a little. I would, but… no neck.',
  'Ducks don’t procrastinate. Mostly.',
  'I never blink. Think about that.',
  'Bread is a lie. Progress is real.',
  'Almost there, probably.',
  'You look great today, by the way.',
  'My other computer is a pond.',
  'Hold my bread.',
  'Duck mode: engaged.',
  'Preening the pixels…',
  'Counting pixels. There are many.',
  'This site has zero breadcrumbs. Rude.',
  'Do not feed the duck. I’m working.',
  'I’d cross my fingers, but… feathers.',
  'Migrating south… through your menus.',
  'Everything is fine. Probably fine. Fine.',
  'Left click, right click, duck click.',
  'I know exactly what I’m doing. Mostly.',
  'Smooth on the surface. Chaos below.',
  'Quietly judging this font choice.',
  'Buffering… just kidding, I’m a duck.',
  'Plotting the shortest waddle to done.',
  'My pond has better UX than this.',
  'Beak calibrated. Continuing.',
  'You blink more than I do. Noted.',
  'Paddle paddle paddle. Click.',
  'Five-star duck, doing five-star work.',
  'One does not simply out-waddle me.',
  'I read the terms and conditions. All of them.',
  'Rubber duck debugging, live edition.',
  'The pond can wait. This can’t.'
]
let phraseBag: string[] = []
function nextPhrase(): string {
  if (!phraseBag.length) phraseBag = [...DUCK_PHRASES].sort(() => Math.random() - 0.5)
  return phraseBag.pop() as string
}

// Rotation is wall-clock driven (a fresh quip every 7-9s), not per event —
// steps range from instant to minutes, which made the deck flicker or stall.
const PHRASE_MIN_MS = 7000
const PHRASE_MAX_MS = 9000

let phraseTimer: NodeJS.Timeout | null = null

export function stopPhraseRotation(): void {
  if (phraseTimer) clearTimeout(phraseTimer)
  phraseTimer = null
}

function schedulePhrase(): void {
  stopPhraseRotation()
  phraseTimer = setTimeout(
    () => {
      setOverlayStatus(nextPhrase())
      schedulePhrase()
    },
    PHRASE_MIN_MS + Math.random() * (PHRASE_MAX_MS - PHRASE_MIN_MS)
  )
}

// Real status moments show immediately; rotation resumes on its own, or —
// with hold=true — stays parked until the matching resume calls this again.
export function stickyStatus(text: string, hold = false): void {
  setOverlayStatus(text)
  if (hold) stopPhraseRotation()
  else schedulePhrase()
}
