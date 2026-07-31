export const DUCK_STRIP = 96
export const CARD_WIDTH = 568
export const BUDDY_WIDTH = DUCK_STRIP + CARD_WIDTH
// Extra width the user can pull the pill out to by its edges.
export const BUDDY_MAX_EXTRA = 200
// The card's uniform padding (26px each side) — width math needs it too.
export const CARD_PAD = 52
// True pill: corner radius = half the collapsed height; taller (expanded)
// states keep the same radius, which still reads as fully rounded.
export const BUDDY_MIN_HEIGHT = 78
export const BUDDY_CORNER_RADIUS = BUDDY_MIN_HEIGHT / 2
export const BUDDY_TOP_MARGIN = 14
export const BUDDY_MAX_HEIGHT = 500
