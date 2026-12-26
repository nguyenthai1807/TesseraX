export const css = `
:host{
  --tx-bg: rgba(255, 255, 255, 0.88);
  --tx-head-bg: rgba(255, 255, 255, 0.72);
  --tx-surface: rgba(15, 23, 42, 0.045);
  --tx-surface-hover: rgba(15, 23, 42, 0.085);
  --tx-card: rgba(255, 255, 255, 0.92);
  --tx-ink: #0f172a;
  --tx-ink2: #475569;
  --tx-ink3: #64748b;
  --tx-border: rgba(15, 23, 42, 0.09);
  --tx-border-strong: rgba(15, 23, 42, 0.16);
  --tx-accent: #0071e3;
  --tx-accent-hover: #005bb5;
  --tx-accent-soft: rgba(0, 113, 227, 0.1);
  --tx-danger: #d92d20;
  --tx-danger-soft: rgba(217, 45, 32, 0.09);
  --tx-warn-bg: rgba(245, 158, 11, 0.12);
  --tx-warn-fg: #92400e;
  --tx-me-bg: linear-gradient(135deg, #0071e3 0%, #0a58ca 100%);
  --tx-me-fg: #ffffff;
  --tx-input-bg: rgba(241, 245, 249, 0.9);
  --tx-shadow: 0 24px 64px rgba(15, 23, 42, 0.22), 0 0 0 1px rgba(255, 255, 255, 0.7) inset;
  --ff-d: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Raleway", "Segoe UI", sans-serif;
  --ff: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Roboto", "Segoe UI", sans-serif;
  --ez: cubic-bezier(.22, 1, .36, 1);
  --safe-b: env(safe-area-inset-bottom, 0px);
  --safe-t: env(safe-area-inset-top, 0px);
  --safe-r: env(safe-area-inset-right, 0px);
  --gap: 20px;
  position: static;
  font: 15px/1.55 var(--ff);
  color: var(--tx-ink);
  font-variant-numeric: lining-nums tabular-nums;
}

:host([data-theme="dark"]){
  --tx-bg: rgba(22, 27, 38, 0.90);
  --tx-head-bg: rgba(28, 35, 50, 0.78);
  --tx-surface: rgba(255, 255, 255, 0.065);
  --tx-surface-hover: rgba(255, 255, 255, 0.115);
  --tx-card: rgba(30, 38, 56, 0.88);
  --tx-ink: #f8fafc;
  --tx-ink2: #cbd5e1;
  --tx-ink3: #94a3b8;
  --tx-border: rgba(255, 255, 255, 0.12);
  --tx-border-strong: rgba(255, 255, 255, 0.22);
  --tx-accent: #3898ff;
  --tx-accent-hover: #58abff;
  --tx-accent-soft: rgba(56, 152, 255, 0.16);
  --tx-danger: #ff6b6b;
  --tx-danger-soft: rgba(255, 107, 107, 0.14);
  --tx-warn-bg: rgba(251, 191, 36, 0.15);
  --tx-warn-fg: #fcd34d;
  --tx-me-bg: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
  --tx-me-fg: #ffffff;
  --tx-input-bg: rgba(255, 255, 255, 0.08);
  --tx-shadow: 0 28px 72px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(255, 255, 255, 0.14) inset;
}

*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;touch-action:manipulation}
button:disabled{cursor:not-allowed}
:focus-visible{outline:2px solid var(--tx-accent);outline-offset:2px}
svg.i{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

.fab{position:fixed;z-index:900;right:calc(20px + var(--safe-r));bottom:calc(var(--tx-chat-fab-bottom,20px) + var(--safe-b));min-height:52px;padding:0 20px 0 16px;display:flex;align-items:center;gap:10px;
background:var(--tx-accent);color:#fff;border-radius:999px;font:600 15px var(--ff-d);box-shadow:0 10px 28px rgba(0,113,227,.32);transition:background-color .18s,transform .18s var(--ez)}
.fab:hover{background:var(--tx-accent-hover);transform:translateY(-1px)}.fab:active{transform:scale(.97)}
:host([compact]) .fab{width:52px;padding:0;justify-content:center}
:host([compact]) .fab span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}

@media(max-width:600px){.fab{width:56px;height:56px;border-radius:28px;padding:0;justify-content:center}.fab span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}

.scrim{position:fixed;inset:0;z-index:901;background:rgba(7,15,30,.36);backdrop-filter:blur(4px);animation:fade .22s}
.panel{position:fixed;z-index:902;display:flex;flex-direction:column;background:var(--tx-bg);color:var(--tx-ink);backdrop-filter:blur(32px) saturate(185%);-webkit-backdrop-filter:blur(32px) saturate(185%);overflow:hidden}
.drawer .panel{top:var(--tx-chat-top,var(--gap));right:var(--gap);bottom:var(--gap);width:var(--tx-chat-width,400px);max-width:calc(100vw - 2*var(--gap));border-radius:28px;border:1px solid var(--tx-border);box-shadow:var(--tx-shadow);transform-origin:calc(100% - 56px) calc(100% - 24px);animation:grow .34s var(--ez)}
.sheet .panel{left:0;right:0;bottom:var(--kb,0px);height:min(80%,var(--vh,100dvh));max-width:680px;margin:0 auto;border-radius:28px 28px 0 0;border:1px solid var(--tx-border);box-shadow:var(--tx-shadow);animation:in-y .34s var(--ez);transition:height .22s var(--ez)}
.sheet.full .panel{height:calc(var(--vh,100dvh) - var(--safe-t) - 10px)}
.sheet .panel.dragging{transition:none}
.note,.log,.ask{animation:rise .3s var(--ez) backwards}.note{animation-delay:.04s}.log{animation-delay:.08s}.ask{animation-delay:.12s}
.fab{animation:pop .24s var(--ez)}
[closing] .panel{animation:shrink .18s ease-in forwards}.sheet[closing] .panel{animation:out-y .18s ease-in forwards}[closing] .scrim{animation:fade-out .18s forwards}
@keyframes grow{from{transform:translateY(16px) scale(.90);opacity:0}}@keyframes shrink{to{transform:translateY(10px) scale(.94);opacity:0}}
@keyframes in-y{from{transform:translateY(100%)}}@keyframes out-y{to{transform:translateY(100%)}}
@keyframes rise{from{transform:translateY(10px);opacity:0}}@keyframes pop{from{transform:scale(.82);opacity:0}}@keyframes fade{from{opacity:0}}@keyframes fade-out{to{opacity:0}}

/* Modern iOS Frosted Header */
.head{position:relative;flex:none;background:var(--tx-head-bg);color:var(--tx-ink);border-bottom:1px solid var(--tx-border);padding:14px 12px 14px 18px;display:flex;align-items:center;gap:6px}
.head h2{flex:1;font:700 17px/1.25 var(--ff-d);letter-spacing:-0.015em;color:var(--tx-ink);min-width:0}
.title-row{display:inline-flex;align-items:center;gap:7px}
.ai-badge{display:inline-flex;align-items:center;justify-content:center;padding:2px 7px;border-radius:999px;font:700 10.5px/1.1 var(--ff);letter-spacing:.05em;background:var(--tx-accent-soft);color:var(--tx-accent);border:1px solid var(--tx-accent)}
.head h2 small{display:block;font:500 12.5px/1.35 var(--ff);color:var(--tx-ink3);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.head button{width:34px;height:34px;display:grid;place-items:center;border-radius:999px;background:var(--tx-surface);color:var(--tx-ink2);transition:background-color .16s,color .16s,transform .16s}
.head button:hover:not(:disabled){background:var(--tx-surface-hover);color:var(--tx-ink);transform:scale(1.04)}.head button:disabled{opacity:.38}
.grip{display:none}
.sheet .head{padding-top:20px;touch-action:none;cursor:grab}
.sheet .grip{display:block;position:absolute;top:7px;left:50%;width:38px;height:4px;margin-left:-19px;border-radius:999px;background:var(--tx-border-strong)}

/* Soft iOS-style Privacy Notice Banner (replaces harsh dark box) */
.note{flex:none;margin:10px 14px 0;padding:10px 14px;border-radius:16px;background:var(--tx-surface);border:1px solid var(--tx-border);font-size:12.5px;line-height:1.45;color:var(--tx-ink2)}
.note b{display:block;font-weight:600;color:var(--tx-accent);margin-bottom:2px}

.panel:focus{outline:none}.log:focus-visible{outline:2px solid var(--tx-accent);outline-offset:-2px}
.log{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:16px 16px 14px;display:flex;flex-direction:column;gap:14px;scroll-padding:16px}
.hello{font:700 21px/1.3 var(--ff-d);letter-spacing:-0.02em;color:var(--tx-ink);text-wrap:balance}
.hello span{display:block;margin-top:6px;font:400 14.5px/1.55 var(--ff);color:var(--tx-ink2)}
.hello b{font-weight:600;color:var(--tx-ink)}

/* iOS Rounded Grouped Suggestion Cards */
.sug{display:flex;flex-direction:column;gap:8px;margin-top:2px}
.sug p{font-size:12.5px;font-weight:600;letter-spacing:.02em;text-transform:uppercase;color:var(--tx-ink3);margin-bottom:2px}
.sug button{display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;min-height:46px;padding:11px 14px;border-radius:16px;border:1px solid var(--tx-border);background:var(--tx-surface);color:var(--tx-ink);font-size:14.5px;font-weight:500;transition:background-color .18s var(--ez),border-color .18s,transform .18s var(--ez)}
.sug button:hover{background:var(--tx-surface-hover);border-color:var(--tx-accent);transform:translateY(-1px)}
.sug svg.i{width:16px;height:16px;color:var(--tx-accent);opacity:.85}

.alert{display:flex;flex-direction:column;gap:8px;background:var(--tx-warn-bg);border:1px solid var(--tx-border);border-radius:16px;padding:12px 14px;color:var(--tx-ink)}
.alert strong{color:var(--tx-warn-fg)}

/* iMessage-style Chat Bubbles */
.me{align-self:flex-end;max-width:84%;background:var(--tx-me-bg);color:var(--tx-me-fg);border-radius:20px 20px 6px 20px;padding:10px 15px;font-size:14.5px;box-shadow:0 4px 14px rgba(0,113,227,.22);white-space:pre-wrap;overflow-wrap:anywhere}
.masked{align-self:flex-end;font-size:12.5px;color:var(--tx-ink3);margin-top:-8px}
.bot{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border-radius:20px 20px 20px 6px;background:var(--tx-surface);border:1px solid var(--tx-border);color:var(--tx-ink);overflow-wrap:anywhere}
.md{display:flex;flex-direction:column;gap:8px}
.md ul,.md ol{padding-left:20px;display:flex;flex-direction:column;gap:5px}
.md li::marker{color:var(--tx-accent);font-weight:600}
.md code{font:500 .92em ui-monospace,Consolas,monospace;background:var(--tx-surface-hover);color:var(--tx-ink);border-radius:6px;padding:2px 6px}
.md pre{position:relative;background:var(--tx-card);border:1px solid var(--tx-border);border-radius:14px;padding:11px 12px;overflow-x:auto;overflow-wrap:normal;font:13.5px/1.55 ui-monospace,Consolas,Menlo,monospace;color:var(--tx-ink)}.md pre code{font:inherit;background:none;padding:0;white-space:pre}
.codewrap{position:relative}.codewrap>button{position:absolute;top:4px;right:4px;width:34px;height:34px;display:grid;place-items:center;border-radius:10px;background:var(--tx-surface);color:var(--tx-ink2)}.codewrap>button:hover{color:var(--tx-accent)}.codewrap svg.i{width:16px;height:16px}.codewrap pre{padding-right:42px}
.md a{color:var(--tx-accent);text-underline-offset:2px}.md .md-head{font-weight:700;color:var(--tx-ink)}

.busy .md>:last-child:not(ul,ol)::after,.busy .md>:last-child>li:last-child::after{content:"";display:inline-block;width:2px;height:1em;margin-left:3px;vertical-align:-2px;background:var(--tx-accent);animation:blink 1s steps(2) infinite}
@keyframes blink{50%{opacity:0}}
.think{display:flex;align-items:center;gap:10px;color:var(--tx-ink2);font-size:14px}
.think i{display:block;position:relative;width:44px;height:3px;border-radius:999px;background:var(--tx-border);overflow:hidden}
.think i::after{content:"";position:absolute;inset:0;background:var(--tx-accent);animation:sew 1.1s ease-in-out infinite}
@keyframes sew{from{transform:translateX(-100%)}to{transform:translateX(100%)}}

figure{background:var(--tx-card);border:1px solid var(--tx-border);border-radius:14px;padding:12px}
figure svg{display:block;width:100%;height:auto}figcaption{font-size:13px;color:var(--tx-ink2);margin-top:8px}
.f-cloth{fill:var(--tx-bg);stroke:var(--tx-border-strong)}.f-set1{fill:#3b82f6}.f-set2{fill:#ef4444}.f-line{stroke:var(--tx-ink2);stroke-width:2;fill:none}.f-label{font:500 13px var(--ff);fill:var(--tx-ink2)}

.act{align-self:flex-start;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:38px;padding:0 16px;border-radius:999px;background:var(--tx-accent-soft);border:1px solid transparent;color:var(--tx-accent);font-size:13.5px;font-weight:600;transition:background-color .16s,color .16s}
.act:hover:not(:disabled){background:var(--tx-accent);color:#fff}.act:disabled{opacity:.45}

.foot{display:flex;align-items:center;gap:2px;flex-wrap:wrap;font-size:12.5px;color:var(--tx-ink3)}
.foot .src{flex:1;min-width:120px}
.foot button{width:32px;height:32px;display:grid;place-items:center;border-radius:999px;transition:background-color .16s,color .16s}
.foot button:hover{background:var(--tx-surface-hover);color:var(--tx-ink)}
.foot button[aria-pressed=true]{background:rgba(16,185,129,.18);color:#10b981}.foot button.down[aria-pressed=true]{background:var(--tx-danger-soft);color:var(--tx-danger)}
.foot svg.i{width:16px;height:16px}.foot .down svg{transform:rotate(180deg)}

.card{border-radius:16px;padding:12px 14px;background:var(--tx-surface);border:1px solid var(--tx-border);display:flex;flex-direction:column;gap:6px;color:var(--tx-ink)}
.card strong{display:flex;gap:8px;align-items:flex-start;line-height:1.4}.card strong svg.i{margin-top:1px}
.card p{color:var(--tx-ink2)}
.card.safety{background:var(--tx-accent-soft);border-color:var(--tx-accent);color:var(--tx-ink)}.card.safety p{color:var(--tx-ink2)}
.card.wait{background:var(--tx-warn-bg)}.card.wait strong{color:var(--tx-warn-fg)}.card.fail{background:var(--tx-danger-soft)}.card.fail strong{color:var(--tx-danger)}

.down-btn{position:absolute;left:50%;transform:translateX(-50%);bottom:100%;margin-bottom:10px;min-height:36px;padding:0 14px;border-radius:999px;background:var(--tx-card);color:var(--tx-ink);border:1px solid var(--tx-border-strong);font-size:13px;font-weight:600;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,.18)}

/* Floating iOS Pill Composer */
.ask{position:relative;flex:none;border-top:1px solid var(--tx-border);padding:10px 14px calc(12px + var(--safe-b));background:var(--tx-head-bg)}
.sheet.kbd .ask{padding-bottom:10px}
.box{display:flex;align-items:flex-end;gap:6px;border:1px solid var(--tx-border-strong);border-radius:24px;padding:4px 5px 4px 6px;background:var(--tx-input-bg);transition:border-color .18s,box-shadow .18s}
.box:focus-within{border-color:var(--tx-accent);box-shadow:0 0 0 3px var(--tx-accent-soft)}
.clip{width:36px;height:36px;border-radius:999px;display:grid;place-items:center;flex:none;color:var(--tx-ink2);transition:background-color .16s,color .16s}.clip:hover{background:var(--tx-surface-hover);color:var(--tx-ink)}
.att{display:flex;align-items:center;gap:10px;margin-bottom:8px;padding:6px 6px 6px 10px;border:1px solid var(--tx-border);border-radius:14px;background:var(--tx-surface)}.att img{width:40px;height:40px;object-fit:cover;border-radius:8px;border:1px solid var(--tx-border)}.att>svg.i{width:24px;height:24px;margin:4px;color:var(--tx-accent)}
.att div{flex:1;min-width:0;font-size:13px;line-height:1.35;color:var(--tx-ink2)}.att b{display:block;font-size:14px;font-weight:600;color:var(--tx-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.att button{width:34px;height:34px;border-radius:999px;display:grid;place-items:center;flex:none}.att button:hover{background:var(--tx-surface-hover)}
.me img{display:block;max-width:100%;max-height:170px;border-radius:12px;margin-bottom:7px;background:#fff}.me .fn{display:flex;gap:8px;align-items:center}
.panel.drop-on .log{outline:2px dashed var(--tx-accent);outline-offset:-8px;background:var(--tx-accent-soft)}

textarea{flex:1;min-width:0;border:0;outline:0;resize:none;background:none;font:15px/1.45 var(--ff);color:var(--tx-ink);padding:7px 4px;max-height:120px}
textarea:focus-visible{outline:none}
textarea::placeholder{color:var(--tx-ink3);opacity:1}
.send{width:36px;height:36px;border-radius:999px;display:grid;place-items:center;background:var(--tx-accent);color:#fff;transition:background-color .16s,transform .16s;flex:none}
.send:hover:not(:disabled){background:var(--tx-accent-hover);transform:scale(1.04)}.send:disabled{background:var(--tx-surface-hover);color:var(--tx-ink3)}.send.stop{background:var(--tx-danger)}
.warn{font-size:13px;color:var(--tx-danger);padding:0 4px 6px}
.cnt{font-size:12px;color:var(--tx-ink3);text-align:right;padding-top:4px}
.ai-disclaimer{margin-top:7px;text-align:center;font-size:11.5px;line-height:1.4;color:var(--tx-ink3);padding:0 4px}
.toast{position:absolute;left:14px;right:14px;bottom:100%;margin-bottom:10px;background:var(--tx-card);color:var(--tx-ink);border:1px solid var(--tx-border-strong);border-radius:16px;display:flex;align-items:center;justify-content:space-between;padding:4px 6px 4px 14px;font-size:14px;box-shadow:0 10px 28px rgba(0,0,0,.22)}
.toast button{min-height:36px;padding:0 12px;font-weight:600;color:var(--tx-accent)}

.ring{position:fixed;z-index:910;pointer-events:none;border:3px solid var(--tx-accent);border-radius:12px;box-shadow:0 0 0 3px #fff,0 0 0 200vmax rgba(7,15,30,.42);transition:left .3s var(--ez),top .3s var(--ez),width .3s var(--ez),height .3s var(--ez)}
.tip{position:fixed;z-index:911;width:min(320px,calc(100vw - 24px));background:var(--tx-card);color:var(--tx-ink);border:1px solid var(--tx-border-strong);border-radius:18px;padding:14px 16px 10px;box-shadow:0 16px 40px rgba(0,0,0,.28)}
.tip small{color:var(--tx-ink3);font-size:13px}.tip p{margin:4px 0 10px}
.tip div{display:flex;justify-content:flex-end;gap:6px}
.tip button{min-height:36px;padding:0 14px;border-radius:999px;font-weight:600;color:var(--tx-accent)}.tip button:hover{background:var(--tx-surface)}
.tip .go{background:var(--tx-accent);color:#fff}.tip .go:hover{background:var(--tx-accent-hover)}

@media (forced-colors:active){.ring{border-color:Highlight}.fab,.send,.act{border:1px solid ButtonText}}
`;
