import { BUDDY_CORNER_RADIUS, CARD_PAD, DUCK_STRIP } from './constants'

// The buddy page. Content renders straight onto native Clear glass; the
// duck lives on the transparent (glass-free) left strip. body.noglass is the
// CSS fallback when the native material is unavailable.
export const BUDDY_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;height:100%;background:transparent;overflow:hidden;
    font-family:-apple-system,system-ui,sans-serif;-webkit-font-smoothing:antialiased;
    user-select:none;}
  /* The whole panel is a drag handle; interactive bits opt out. */
  #wrap{display:flex;align-items:center;height:100vh;-webkit-app-region:drag;}
  input,button{-webkit-app-region:no-drag;}
  /* The duckie floats completely free: no backdrop, no shadow blob — just
     the emoji. It doubles as the expand/collapse toggle during a run, so it
     opts out of the drag region. */
  #duck{flex:0 0 ${DUCK_STRIP}px;text-align:center;font-size:64px;line-height:1;
    transform:scaleX(-1);-webkit-app-region:no-drag;
    animation:bob 3.2s ease-in-out infinite;transition:opacity .3s ease-out;}
  @keyframes bob{0%,100%{transform:scaleX(-1) translateY(0) rotate(0deg)}
    50%{transform:scaleX(-1) translateY(-4px) rotate(-3deg)}}
  body.running #duck{animation-duration:1.5s;cursor:pointer;}
  /* While the duckie is out pointing at targets, its perch sits empty (the
     strip stays clickable as the expand toggle). */
  body.away #duck{opacity:0;}
  /* A steady tint over the glass: keeps the liquid look but guarantees the
     text never washes out on bright backgrounds or when the window is
     inactive (Clear glass alone gets too transparent). */
  #card{flex:1;height:100%;box-sizing:border-box;border-radius:${BUDDY_CORNER_RADIUS}px;
    padding:26px;display:flex;flex-direction:column;justify-content:center;color:#fff;
    background:linear-gradient(160deg,rgba(38,20,66,.40),rgba(16,8,32,.48));
    border:1px solid rgba(255,255,255,.16);
    position:relative;overflow:hidden;}
  /* State tints, Dynamic-Island style: an HTML layer over the liquid glass,
     opaque at the top and melting to transparent at the bottom. Purple while
     a question is up, green on a successful finish, absent otherwise. Each
     slides down into place and slides back up away. */
  .tint{position:absolute;left:0;right:0;top:0;height:100%;pointer-events:none;
    opacity:0;transform:translateY(-101%);
    transition:transform .55s cubic-bezier(.25,1,.3,1),opacity .35s ease;}
  #tintq{background:linear-gradient(180deg,rgba(168,85,247,.74) 0%,
    rgba(168,85,247,.52) 40%,rgba(168,85,247,.24) 74%,rgba(168,85,247,0) 100%);}
  #tintok{background:linear-gradient(180deg,rgba(52,211,153,.68) 0%,
    rgba(52,211,153,.46) 40%,rgba(52,211,153,.2) 74%,rgba(52,211,153,0) 100%);}
  body.asking #tintq{opacity:1;transform:translateY(0);}
  body.finished #tintok{opacity:1;transform:translateY(0);}
  /* Content stack: a flex column so child margins count toward its height —
     the ResizeObserver watches THIS, not the window-sized card. It paints
     above the tint layers. */
  #stack{display:flex;flex-direction:column;position:relative;z-index:1;}
  body.noglass #card{background:linear-gradient(160deg,rgba(44,24,74,.93),rgba(22,14,38,.95));
    border:1px solid rgba(168,85,247,.4);}

  /* Status row (running + summary). */
  #status{display:none;align-items:center;font-size:19px;font-weight:600;
    letter-spacing:.2px;text-shadow:0 1px 3px rgba(0,0,0,.4);}
  body.running #status{display:flex;}
  #stext{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  /* Thinking shimmer: a soft light-yellow band drifting back and forth
     across the whole bar. Two co-prime animation periods make the sweep
     feel unpredictable rather than metronomic. Really subtle. */
  #shimmer{position:absolute;top:0;bottom:0;left:-45%;width:45%;pointer-events:none;
    display:none;
    background:linear-gradient(90deg,rgba(255,238,170,0) 0%,rgba(255,238,170,.11) 50%,
      rgba(255,238,170,0) 100%);}
  body.running #shimmer{display:block;
    animation:shx 3.7s cubic-bezier(.45,.05,.55,.95) infinite alternate,
      sho 2.3s ease-in-out infinite;}
  body.asking #shimmer{display:none;}
  @keyframes shx{from{transform:translateX(0)}to{transform:translateX(322%)}}
  @keyframes sho{0%,100%{opacity:.55}50%{opacity:1}}
  /* Claude's reasoning stays tucked away while thinking — the bar keeps its
     compact pill — and unfolds when the duckie is clicked. */
  #thought{display:none;margin-top:7px;font-size:19px;line-height:1.4;
    color:rgba(255,255,255,.78);text-shadow:0 1px 2px rgba(0,0,0,.35);
    -webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;}
  body.running.expanded #thought{display:-webkit-box;}
  #thought:empty{display:none !important;}

  /* Verdict (summary mode) — plain text, flush with everything else; the
     green tint carries the success signal. */
  #verdict{display:none;font-size:19px;line-height:1.45;
    text-shadow:0 1px 3px rgba(0,0,0,.4);}
  body.summary #verdict{display:block;}
  #vtext{font-weight:550;}

  /* Question block (running mode, on demand). */
  #ask{display:none;margin-top:12px;padding-top:12px;border-top:1px solid rgba(255,255,255,.22);}
  #ask.show{display:block;animation:in .24s ease-out;}
  /* Question-only view: while a question (or pause chat) is up, the status
     and thought chrome disappear — just the question and its answers. */
  body.asking #status{display:none !important;}
  body.asking #thought{display:none !important;}
  body.asking #ask{margin-top:0;padding-top:0;border-top:none;}
  @keyframes in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}
  /* The question — plain text, flush with the answers below. */
  #askq{font-size:19px;line-height:1.4;font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.4);}
  /* Rendered mini-markdown (questions + summaries). */
  .md p{margin:0;}
  .md p+p{margin-top:6px;}
  .md ul{margin:6px 0 0;padding-left:22px;}
  .md li{margin-top:3px;}
  .md code{background:rgba(255,255,255,.14);padding:1px 6px;border-radius:6px;
    font-family:ui-monospace,SFMono-Regular,'SF Mono',Menlo,monospace;font-size:.9em;}
  /* Bold accents follow the tint behind them: purple while a question is up,
     mint on the green success card — lilac on green was unreadable. */
  .md b{color:#e9d5ff;}
  body.finished .md b{color:#a7f3d0;}
  .md i{color:rgba(255,255,255,.88);}
  /* Word-by-word reveal (see reveal()): each word fades/rises in on a
     stagger — reading rhythm. Compositor-only (opacity/transform), so it
     stays smooth with zero dependencies. */
  .w{display:inline-block;opacity:0;animation:win .32s cubic-bezier(.35,0,.25,1) forwards;}
  @keyframes win{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
  /* Big, tappable, liquid-glassy reply pills — duckie style. ONE row,
     always, and NEVER truncated: the row takes its natural width
     (max-content) and reportHeight tells the host how wide the window must
     grow so every pill shows in full. Clear space between the question and
     its answers keeps the grouping obvious. */
  #askopts{display:flex;flex-wrap:nowrap;gap:10px;margin-top:18px;width:max-content;}
  #askopts button{font-size:16.5px;font-weight:650;color:#fff;font-family:inherit;
    background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.32);
    border-radius:999px;padding:12px 24px;cursor:pointer;
    flex:0 0 auto;white-space:nowrap;
    box-shadow:0 4px 14px rgba(20,4,44,.28), inset 0 1px 0 rgba(255,255,255,.25);
    text-shadow:0 1px 2px rgba(0,0,0,.3);
    transition:transform .1s, background .15s;}
  #askopts button:hover{background:rgba(168,85,247,.5);transform:translateY(-1px);}
  #askopts button:active{transform:scale(.97);}
  #askopts button.ghost{background:transparent;border-style:dashed;
    color:rgba(230,220,250,.75);box-shadow:none;}
  #askopts button.ghost:hover{color:#fff;background:rgba(255,255,255,.1);}
  /* Type-your-own lives where the pills were: back arrow + an input dressed
     exactly like the reply pills, all on ONE row. */
  #askrow{display:flex;gap:10px;margin-top:18px;align-items:center;}
  #askback{display:none;flex:none;width:47px;height:47px;font-size:19px;font-weight:650;
    color:#fff;font-family:inherit;cursor:pointer;
    background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.32);
    border-radius:999px;
    box-shadow:0 4px 14px rgba(20,4,44,.28), inset 0 1px 0 rgba(255,255,255,.25);
    transition:transform .1s, background .15s;}
  #askback:hover{background:rgba(168,85,247,.5);}
  #askback:active{transform:scale(.94);}
  #askin{flex:1;box-sizing:border-box;padding:12px 24px;font-size:16.5px;font-weight:600;
    font-family:inherit;color:#fff;user-select:text;outline:none;
    background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.32);
    border-radius:999px;
    box-shadow:0 4px 14px rgba(20,4,44,.28), inset 0 1px 0 rgba(255,255,255,.25);}
  #askin:focus{border-color:rgba(216,180,254,.85);box-shadow:0 0 0 3px rgba(168,85,247,.25);}
  #askin::placeholder{color:rgba(255,255,255,.5);}
  #asksend{font-size:15px;font-weight:650;color:#fff;border:none;border-radius:999px;
    padding:12px 22px;cursor:pointer;background:linear-gradient(135deg,#c77dff,#7c3aed);
    box-shadow:0 2px 10px rgba(124,58,237,.4);}

  /* The big Spotlight input (idle + summary). */
  #bigrow{display:none;align-items:center;gap:10px;-webkit-app-region:no-drag;}
  body.idle #bigrow{display:flex;}
  body.summary #bigrow{display:flex;margin-top:10px;}
  #bigin{flex:1;box-sizing:border-box;padding:6px 2px;font-size:19px;font-weight:500;
    font-family:inherit;color:#fff;background:transparent;border:none;outline:none;
    user-select:text;text-shadow:0 1px 3px rgba(0,0,0,.35);caret-color:#c77dff;}
  #bigin::placeholder{color:rgba(255,255,255,.55);}
</style></head><body class="noglass idle">
  <div id="wrap">
    <div id="duck">🐤</div>
    <div id="card">
      <div id="tintq" class="tint"></div>
      <div id="tintok" class="tint"></div>
      <div id="shimmer"></div>
      <div id="stack">
        <div id="status"><span id="stext">Getting ready…</span></div>
        <div id="thought"></div>
        <div id="verdict"><div id="vtext"></div></div>
        <div id="ask">
          <div id="askq"><div id="askqtext"></div></div>
          <div id="askopts"></div>
          <div id="askrow">
            <button id="askback" title="Back to the buttons">&#8592;</button>
            <input id="askin" placeholder="Type your reply…" />
            <button id="asksend">Send</button>
          </div>
        </div>
        <div id="bigrow">
          <input id="bigin" placeholder="What can I do for you?" />
        </div>
      </div>
    </div>
  </div>
  <script>
    var stext=document.getElementById('stext'),thought=document.getElementById('thought'),
        ask=document.getElementById('ask'),askqtext=document.getElementById('askqtext'),
        askopts=document.getElementById('askopts'),askin=document.getElementById('askin'),
        asksend=document.getElementById('asksend'),bigin=document.getElementById('bigin'),
        vtext=document.getElementById('vtext'),card=document.getElementById('card'),
        askback=document.getElementById('askback'),duck=document.getElementById('duck');

    // Safe mini-markdown: everything is HTML-escaped FIRST, then only our
    // own whitelisted tags are introduced (bold, italic, code, bullets).
    function md(t){
      var esc=String(t||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      esc=esc.replace(/\`([^\`]+)\`/g,'<code>$1</code>')
             .replace(/\\*\\*([^*]+)\\*\\*/g,'<b>$1</b>')
             .replace(/(^|\\s)\\*([^*\\n]+)\\*(?=\\s|$)/g,'$1<i>$2</i>');
      var out=[],inList=false;
      esc.split(/\\n/).forEach(function(l){
        var m=l.match(/^\\s*[-•]\\s+(.*)$/);
        if(m){if(!inList){out.push('<ul>');inList=true;}out.push('<li>'+m[1]+'</li>');}
        else{if(inList){out.push('</ul>');inList=false;}if(l.trim())out.push('<p>'+l+'</p>');}
      });
      if(inList)out.push('</ul>');
      return out.join('');
    }

    // Word-by-word reveal: wrap every word of the (already-rendered) content
    // in a stagger-delayed span. Works on plain text and md() output alike —
    // it walks text nodes, so words inside <b>/<i>/<code> keep their styling.
    // ~75ms/word reads naturally; long texts compress so nothing drags past
    // ~2s. Re-running is safe: innerHTML/textContent was just replaced.
    function reveal(el){
      var walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,null),tn,texts=[];
      while((tn=walker.nextNode()))if(tn.nodeValue.trim())texts.push(tn);
      var total=0;
      texts.forEach(function(t){total+=t.nodeValue.split(/\\s+/).filter(Boolean).length;});
      if(!total)return;
      var step=Math.min(90,2200/total),i=0;
      texts.forEach(function(t){
        var frag=document.createDocumentFragment();
        t.nodeValue.split(/(\\s+)/).forEach(function(part){
          if(!part)return;
          if(/^\\s+$/.test(part)){frag.appendChild(document.createTextNode(part));return;}
          var s=document.createElement('span');
          s.className='w';
          s.style.animationDelay=Math.round(i*step)+'ms';
          s.textContent=part;
          frag.appendChild(s);
          i++;
        });
        t.parentNode.replaceChild(frag,t);
      });
    }

    function setMode(m){
      document.body.classList.remove('idle','running','summary','expanded','away','asking','finished');
      document.body.classList.add(m);
      if(m==='running'){window.__collapse();}
    }
    window.__duckAway=function(on){document.body.classList.toggle('away',!!on);};
    // Click the duckie mid-run to peek at (or tuck away) Claude's thinking —
    // the bar stays a compact pill while it works, and grows on demand.
    duck.onclick=function(){
      if(document.body.classList.contains('running'))
        document.body.classList.toggle('expanded');
    };
    window.__glass=function(on){document.body.classList.toggle('noglass',!on);};
    window.__mode=setMode;
    window.__status=function(t){stext.textContent=t;reveal(stext);};
    window.__thought=function(t){thought.textContent=t||'';if(t)reveal(thought);};
    window.__finish=function(ok,text){
      vtext.className='md';vtext.innerHTML=md(text);reveal(vtext);
      bigin.value='';bigin.placeholder='What next?';
      setMode('summary');
      if(ok)document.body.classList.add('finished');
      setTimeout(function(){try{bigin.focus();}catch(e){}},80);
    };
    var askrow=document.getElementById('askrow');
    var chatMode=false;
    // withBack: entered from the option pills — show the back arrow (returns
    // to the pills) and drop Send (Enter submits); the row stays a single line.
    function showAskRow(withBack){
      askrow.style.display='flex';
      askback.style.display=withBack?'block':'none';
      asksend.style.display=withBack?'none':'';
      askin.placeholder=withBack?'Type and press \\u23CE':'Type your reply\\u2026';
      if(window.api&&window.api.computerHudFocus)window.api.computerHudFocus(true);
      setTimeout(function(){try{askin.focus();}catch(e){}},60);
    }
    askback.onclick=function(){
      askrow.style.display='none';
      askopts.style.display='';
    };
    // ESC pause: sending a message resumes immediately (it rides along as a
    // mid-run steer); the Resume button is for continuing with nothing to say.
    window.__pauseChat=function(on){
      chatMode=!!on;
      if(on){
        askqtext.className='md';
        askqtext.innerHTML=md("**Paused.** Tell me anything and I'll get right on it.");
        reveal(askqtext);
        askopts.innerHTML='';
        var r=document.createElement('button');
        r.textContent='Resume \\u25B8';
        r.onclick=function(){if(window.api&&window.api.computerResume)window.api.computerResume();};
        askopts.appendChild(r);
        ask.classList.add('show');
        document.body.classList.add('asking');
        askin.value='';
        showAskRow(false);
      }else{
        window.__collapse();
      }
    };
    window.__ask=function(question,opts){
      askqtext.className='md';askqtext.innerHTML=md(question);reveal(askqtext);
      askopts.innerHTML='';askopts.style.display='';
      var list=opts||[];
      list.forEach(function(o){
        var b=document.createElement('button');b.textContent=o;
        b.onclick=function(){submitAnswer(o);};askopts.appendChild(b);
      });
      askin.value='';
      if(list.length){
        // Pills first; "Type…" swaps the whole row for back-arrow + input.
        askrow.style.display='none';
        var t=document.createElement('button');
        t.textContent='Type…';t.className='ghost';
        t.onclick=function(){askopts.style.display='none';showAskRow(true);};
        askopts.appendChild(t);
      }else{
        showAskRow(false);
      }
      ask.classList.add('show');
      document.body.classList.add('asking');
    };
    window.__collapse=function(){
      chatMode=false;
      ask.classList.remove('show');
      document.body.classList.remove('asking');
      askopts.innerHTML='';askopts.style.display='';
      askrow.style.display='';askback.style.display='none';asksend.style.display='';
    };

    function submitAnswer(val){
      var v=(val==null?askin.value:val).trim();
      if(!v)return;
      if(window.api&&window.api.computerUseAnswer)window.api.computerUseAnswer(v);
      askin.value='';
      if(chatMode){
        // Sending IS resuming — the message lands in the run and Duckie
        // picks the task right back up.
        stext.textContent='On it…';
      }
      window.__collapse();
    }
    function submitTask(){
      var v=bigin.value.trim();
      if(!v)return;
      bigin.value='';
      stext.textContent='On it…';thought.textContent='';
      setMode('running');
      if(window.api&&window.api.computerUseStart)window.api.computerUseStart(v);
    }

    // ── Dropped files/folders ────────────────────────────────────
    // Mid-run they go straight to Claude as a steering note.
    document.addEventListener('dragover',function(e){e.preventDefault();});
    document.addEventListener('drop',function(e){
      e.preventDefault();
      if(!document.body.classList.contains('running'))return;
      var fs=e.dataTransfer&&e.dataTransfer.files;
      if(!fs||!fs.length)return;
      var paths=[];
      for(var i=0;i<fs.length;i++){
        var p=window.api&&window.api.getPathForFile?window.api.getPathForFile(fs[i]):'';
        if(p)paths.push(p);
      }
      if(!paths.length)return;
      if(window.api&&window.api.computerUseAnswer)
        window.api.computerUseAnswer('I just dropped file(s) for you \\u2014 use them as reference: '+paths.join(', '));
      stext.textContent='Got the file'+(paths.length>1?'s':'')+' \\u2014 thanks!';
    });
    asksend.onclick=function(){submitAnswer();};
    askin.addEventListener('keydown',function(e){
      if(e.key==='Enter')submitAnswer();
      else if(e.key==='Escape'&&askback.style.display==='block')askback.onclick();
    });
    bigin.addEventListener('keydown',function(e){
      if(e.key==='Enter')submitTask();
      else if(e.key==='Escape'&&window.api&&window.api.buddyHide)window.api.buddyHide();
    });
    // The moment the task input gains focus, the main process pre-warms the
    // Claude session (CLI boot + system prompt) while the user types.
    bigin.addEventListener('focus',function(){
      if(window.api&&window.api.computerPrewarm)window.api.computerPrewarm();
    });
    // Ask flow on a non-focusable window: request focus on mousedown.
    askin.addEventListener('mousedown',function(){
      if(window.api&&window.api.computerHudFocus)window.api.computerHudFocus(true);
      setTimeout(function(){try{askin.focus();}catch(e){}},80);
    });
    // Window size follows the content: height is the stack's natural height
    // (+ card padding); width is only ever demanded by the reply pills —
    // while a question is up, report the window width that shows every pill
    // in full on one line (the host clamps and animates). askW holds the
    // widest demand of the current question so switching pills -> type-your-
    // own doesn't yank the window narrower mid-question; collapsing the
    // question (leaving 'asking') releases it.
    var stackEl=document.getElementById('stack');
    var askW=0;
    function reportHeight(){
      var h=stackEl.getBoundingClientRect().height+52;
      if(!document.body.classList.contains('asking'))askW=0;
      else if(askopts.style.display!=='none'&&askopts.offsetWidth)
        askW=Math.max(askW,${DUCK_STRIP}+${CARD_PAD}+Math.ceil(askopts.getBoundingClientRect().width));
      if(window.api&&window.api.computerHudResize)window.api.computerHudResize(Math.ceil(h),askW);
    }
    new ResizeObserver(reportHeight).observe(stackEl);
  </script>
</body></html>`
