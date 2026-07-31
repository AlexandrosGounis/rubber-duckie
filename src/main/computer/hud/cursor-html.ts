// Full-screen click-through overlay page: flying duckie, target ring, click
// ripple. The real macOS cursor stays visible and does the actual moving.
export const CURSOR_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;height:100vh;width:100vw;overflow:hidden;background:transparent;}
  /* The flying duckie: glides to sit just LEFT of the next target, beak
     pointing at it — the playful "the cursor is going here" marker. The real
     macOS cursor stays visible and does the actual moving. */
  #duck{position:fixed;top:0;left:0;font-size:64px;line-height:1;pointer-events:none;
    opacity:0;transform:translate(-200px,-200px);will-change:transform;
    transition:transform .45s cubic-bezier(.3,1.5,.35,1),opacity .25s ease-out;}
  #duck .glyph{display:inline-block;transform:scaleX(-1);
    animation:dbob 1.4s ease-in-out infinite;}
  @keyframes dbob{0%,100%{transform:scaleX(-1) translateY(0) rotate(0deg)}
    50%{transform:scaleX(-1) translateY(-5px) rotate(-6deg)}}
  /* Target ring: marks the element the cursor is heading to. Pops in, then
     breathes until the action lands. */
  #target{position:fixed;top:0;left:0;width:46px;height:46px;margin:-23px 0 0 -23px;
    border-radius:50%;pointer-events:none;opacity:0;
    border:2.5px solid rgba(199,125,255,.95);
    box-shadow:0 0 20px 5px rgba(168,85,247,.55), inset 0 0 14px rgba(199,125,255,.4);
    transform:translate(var(--tx,-200px),var(--ty,-200px)) scale(.2);
    transition:opacity .15s ease-out;}
  #target.on{opacity:1;animation:tin .28s cubic-bezier(.2,1.4,.4,1) forwards,
    tbreathe 1.1s ease-in-out .28s infinite;}
  @keyframes tin{from{transform:translate(var(--tx),var(--ty)) scale(.2)}
    to{transform:translate(var(--tx),var(--ty)) scale(1)}}
  @keyframes tbreathe{0%,100%{transform:translate(var(--tx),var(--ty)) scale(1)}
    50%{transform:translate(var(--tx),var(--ty)) scale(1.16)}}
  #pulse{position:fixed;top:0;left:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;
    transform:translate(-200px,-200px);pointer-events:none;opacity:0;
    border:3px solid rgba(199,125,255,.9);box-shadow:0 0 16px 5px rgba(168,85,247,.5);}
  #pulse.go{animation:p .5s ease-out;}
  @keyframes p{0%{opacity:.9;transform:translate(var(--px),var(--py)) scale(.4)}
    100%{opacity:0;transform:translate(var(--px),var(--py)) scale(1.5)}}
</style></head><body>
  <div id="target"></div>
  <div id="pulse"></div>
  <div id="duck"><span class="glyph">🐤</span></div>
  <script>
    var pulse=document.getElementById('pulse'),target=document.getElementById('target'),
        duck=document.getElementById('duck');
    window.__pulse=function(x,y){
      pulse.style.setProperty('--px',x+'px');pulse.style.setProperty('--py',y+'px');
      pulse.classList.remove('go');void pulse.offsetWidth;pulse.classList.add('go');};
    window.__target=function(x,y){
      target.style.setProperty('--tx',x+'px');target.style.setProperty('--ty',y+'px');
      target.classList.remove('on');void target.offsetWidth;target.classList.add('on');};
    window.__targetOff=function(){target.classList.remove('on');};
    // Park the duckie just left of the target element's LEFT EDGE (x is the
    // edge, y the element's vertical center), beak (it faces right) pointing
    // at it. Clamped so it never slides off-screen.
    window.__duckTo=function(x,y){
      duck.style.transform='translate('+Math.max(0,x-72)+'px,'+(y-34)+'px)';
      duck.style.opacity='1';};
    window.__duckHide=function(){duck.style.opacity='0';};
  </script>
</body></html>`
