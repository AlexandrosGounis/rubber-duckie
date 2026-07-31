// Barrel for the Rubber Duckie HUD — buddy pill window (idle / running /
// summary modes) + the run-time cursor overlay. Implementation in ./hud/*.
export { showBuddy, hideBuddy } from './hud/buddy-window'
export {
  buddyRunStarted,
  buddyRunFinished,
  setOverlayStatus,
  setOverlayThought,
  showOverlayQuestion,
  collapseOverlayQuestion,
  showChatPause,
  hideChatPause,
  setHudFocus,
  setOverlayInteractive,
  shieldHud,
  resizeHud
} from './hud/buddy-hud'
export {
  showOverlay,
  hideOverlay,
  pulseCursor,
  showTarget,
  hideTarget,
  duckPoint,
  duckRest
} from './hud/cursor-overlay'
