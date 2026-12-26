export const css = `
:host{--c-navy:var(--navy,#071d3c);--c-navy2:var(--navy-2,#042854);--c-red:var(--red,#ad0303);--c-red2:var(--red-dark,#8a0202);
--c-paper:var(--paper,#f3f4f6);--c-ink:var(--ink,#202228);--c-ink2:var(--ink-2,#474c57);--c-line:var(--line,#d9dde4);--c-line2:var(--line-strong,#8b93a3);
--ff-d:var(--display,"Raleway","Segoe UI",sans-serif);--ff:var(--sans,"Roboto","Segoe UI",sans-serif);--ez:cubic-bezier(.16,1,.3,1);
--safe-b:env(safe-area-inset-bottom,0px);--safe-t:env(safe-area-inset-top,0px);--safe-r:env(safe-area-inset-right,0px);
--gap:20px;position:static;font:15px/1.55 var(--ff);color:var(--c-ink);font-variant-numeric:tabular-nums}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;touch-action:manipulation}
button:disabled{cursor:not-allowed}
:focus-visible{outline:2px solid var(--c-red);outline-offset:2px}
svg.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

.fab{position:fixed;z-index:900;right:calc(20px + var(--safe-r));bottom:calc(var(--tx-chat-fab-bottom,20px) + var(--safe-b));min-height:52px;padding:0 20px 0 16px;display:flex;align-items:center;gap:10px;
background:var(--c-red);color:#fff;border-radius:26px;font:600 15px var(--ff-d);box-shadow:0 6px 18px rgba(7,29,60,.28);transition:background-color .16s,transform .16s var(--ez)}
.fab:hover{background:var(--c-red2)}.fab:active{transform:scale(.97)}
.fab:focus-visible{outline:3px solid var(--c-navy);outline-offset:3px}
.fab svg.i{width:24px;height:24px}
:host([compact]) .fab{width:52px;padding:0;justify-content:center}
:host([compact]) .fab span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}

@media(max-width:600px){.fab{width:56px;height:56px;border-radius:28px;padding:0;justify-content:center}.fab span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}

.scrim{position:fixed;inset:0;z-index:901;background:rgba(7,29,60,.45);animation:fade .24s}
.panel{position:fixed;z-index:902;display:flex;flex-direction:column;background:#fff;overflow:hidden}
.drawer .panel{top:var(--tx-chat-top,var(--gap));right:var(--gap);bottom:var(--gap);width:var(--tx-chat-width,392px);max-width:calc(100vw - 2*var(--gap));border-radius:18px;box-shadow:0 0 0 1px rgba(7,29,60,.08),0 6px 16px rgba(7,29,60,.14),0 24px 60px rgba(7,29,60,.28);transform-origin:calc(100% - 70px) calc(100% - 24px);animation:grow .36s var(--ez)}
.sheet .panel{left:0;right:0;bottom:var(--kb,0px);height:min(78%,var(--vh,100dvh));max-width:680px;margin:0 auto;border-radius:20px 20px 0 0;animation:in-y .36s var(--ez);transition:height .22s var(--ez)}
.sheet.full .panel{height:calc(var(--vh,100dvh) - var(--safe-t) - 10px)}
.sheet .panel.dragging{transition:none}
/* Khung lớn dần từ nút mở, rồi nội dung hiện theo thứ tự từ trên xuống. Đóng nhanh hơn mở. */
.note,.log,.ask{animation:rise .34s var(--ez) backwards}.note{animation-delay:.05s}.log{animation-delay:.1s}.ask{animation-delay:.14s}
.fab{animation:pop .26s var(--ez)}
[closing] .panel{animation:shrink .18s ease-in forwards}.sheet[closing] .panel{animation:out-y .18s ease-in forwards}[closing] .scrim{animation:fade-out .18s forwards}
@keyframes grow{from{transform:translateY(14px) scale(.86);opacity:0}}@keyframes shrink{to{transform:translateY(10px) scale(.92);opacity:0}}
@keyframes in-y{from{transform:translateY(100%)}}@keyframes out-y{to{transform:translateY(100%)}}
@keyframes rise{from{transform:translateY(12px);opacity:0}}@keyframes pop{from{transform:scale(.8);opacity:0}}@keyframes fade{from{opacity:0}}@keyframes fade-out{to{opacity:0}}

.head{position:relative;flex:none;background:var(--c-navy);color:#fff;padding:12px 8px 12px 16px;display:flex;align-items:center;gap:4px}
.head h2{flex:1;font:700 17px/1.3 var(--ff-d);min-width:0}
.head h2 small{display:block;font:400 13px/1.35 var(--ff);color:#c6d3e6;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.head button{width:44px;height:44px;display:grid;place-items:center;border-radius:6px;color:#c6d3e6;transition:background-color .16s,color .16s}
.head button:hover:not(:disabled){background:var(--c-navy2);color:#fff}.head button:disabled{opacity:.4}
.head :focus-visible{outline-color:#fff;outline-offset:-3px}
.grip{display:none}
.sheet .head{padding-top:18px;touch-action:none;cursor:grab}
.sheet .grip{display:block;position:absolute;top:7px;left:50%;width:40px;height:4px;margin-left:-20px;border-radius:2px;background:#7f93b0}

.note{flex:none;padding:8px 16px;background:var(--c-paper);border-bottom:1px solid var(--c-line);font-size:12.5px;line-height:1.45;color:var(--c-ink2)}
.note b{display:block;font-weight:600;color:var(--c-red2)}

.panel:focus{outline:none}.log:focus-visible{outline:2px solid var(--c-navy2);outline-offset:-2px}
.log{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:18px 16px 12px;display:flex;flex-direction:column;gap:18px;scroll-padding:16px}
.hello{font:400 21px/1.35 var(--ff-d);text-wrap:balance}.hello{font-weight:700}.hello span{display:block;margin-top:6px;font:400 15px/1.55 var(--ff);color:var(--c-ink2)}.hello b{font-weight:600;color:var(--c-ink)}
.sug{display:flex;flex-direction:column}
.sug p{font-size:13px;color:var(--c-ink2);margin-bottom:4px}
.sug button{display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;min-height:46px;padding:10px 4px;border-bottom:1px solid var(--c-line);color:var(--c-navy2);font-weight:500;transition:background-color .16s,padding .16s var(--ez)}
.sug button:hover{background:var(--c-paper);padding-left:10px}
.sug svg.i{width:16px;height:16px;color:var(--c-red)}
.alert{display:flex;flex-direction:column;gap:8px;background:#fdf5e0;border-radius:6px;padding:12px 14px}
.alert strong{color:#6b4300}

.me{align-self:flex-end;max-width:86%;background:var(--c-navy);color:#fff;border-radius:12px 12px 2px 12px;padding:9px 13px;white-space:pre-wrap;overflow-wrap:anywhere}
.masked{align-self:flex-end;font-size:12.5px;color:var(--c-ink2);margin-top:-12px}
.bot{display:flex;flex-direction:column;gap:10px;overflow-wrap:anywhere}
.md{display:flex;flex-direction:column;gap:9px}
.md ul,.md ol{padding-left:21px;display:flex;flex-direction:column;gap:6px}
.md li::marker{color:var(--c-red);font-weight:600}
.md code{font:500 .93em var(--ff);background:var(--c-paper);border-radius:3px;padding:1px 5px}
.md pre{position:relative;background:var(--c-paper);border:1px solid var(--c-line);border-radius:8px;padding:11px 12px;overflow-x:auto;overflow-wrap:normal;font:13px/1.55 ui-monospace,Consolas,"Cascadia Mono",Menlo,monospace}.md pre code{font:inherit;background:none;padding:0;white-space:pre}
.codewrap{position:relative}.codewrap>button{position:absolute;top:1px;right:1px;width:40px;height:40px;display:grid;place-items:center;border-radius:8px;background:var(--c-paper);color:var(--c-ink2)}.codewrap>button:hover{color:var(--c-navy2)}.codewrap svg.i{width:17px;height:17px}.codewrap pre{padding-right:44px}
.md a{color:#1d5397;text-underline-offset:2px}.md .md-head{font-weight:700}
.busy .md>:last-child:not(ul,ol)::after,.busy .md>:last-child>li:last-child::after{content:"";display:inline-block;width:2px;height:1em;margin-left:3px;vertical-align:-2px;background:var(--c-red);animation:blink 1s steps(2) infinite}
@keyframes blink{50%{opacity:0}}
.think{display:flex;align-items:center;gap:10px;color:var(--c-ink2);font-size:14px}
.think i{display:block;position:relative;width:46px;height:2px;background:repeating-linear-gradient(90deg,var(--c-line2) 0 6px,transparent 6px 10px);overflow:hidden}
.think i::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,var(--c-red) 0 6px,#fff 6px 10px);animation:sew 1.1s steps(5) infinite}
@keyframes sew{from{transform:translateX(-100%)}to{transform:translateX(0)}}
figure{background:var(--c-paper);border-radius:6px;padding:12px}
figure svg{display:block;width:100%;height:auto}figcaption{font-size:12.5px;color:var(--c-ink2);margin-top:8px}
.f-cloth{fill:#fff;stroke:var(--c-line)}.f-set1{fill:#1d5397}.f-set2{fill:var(--c-red)}.f-line{stroke:var(--c-ink2);stroke-width:2;fill:none}.f-label{font:500 11.5px var(--ff);fill:var(--c-ink2)}
.act{align-self:flex-start;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 16px;border-radius:6px;border:1px solid var(--c-navy2);color:var(--c-navy2);font-weight:600;transition:background-color .16s,color .16s}
.act:hover:not(:disabled){background:var(--c-navy2);color:#fff}.act:disabled{border-color:var(--c-line2);color:var(--c-ink2)}
.foot{display:flex;align-items:center;gap:2px;flex-wrap:wrap;font-size:12.5px;color:var(--c-ink2)}
.foot .src{flex:1;min-width:130px}
.foot button{width:40px;height:40px;display:grid;place-items:center;border-radius:6px;transition:background-color .16s,color .16s}
.foot button:hover{background:var(--c-paper);color:var(--c-navy2)}
.foot button[aria-pressed=true]{background:#e9f6ee;color:#14693a}.foot button.down[aria-pressed=true]{background:#fdf0ef;color:var(--c-red)}
.foot svg.i{width:18px;height:18px}.foot .down svg{transform:rotate(180deg)}
.card{border-radius:6px;padding:13px 15px;background:var(--c-paper);display:flex;flex-direction:column;gap:8px}
.card strong{display:flex;gap:9px;align-items:flex-start;line-height:1.4}.card strong svg.i{margin-top:1px}
.card p{color:var(--c-ink2)}
.card.safety{background:var(--c-navy);color:#fff}.card.safety p{color:#dde6f2}
.card.wait{background:#fdf5e0}.card.wait strong{color:#6b4300}.card.fail{background:#fdf0ef}.card.fail strong{color:var(--c-red2)}

.down-btn{position:absolute;left:50%;transform:translateX(-50%);bottom:100%;margin-bottom:10px;min-height:40px;padding:0 14px;border-radius:20px;background:#fff;border:1px solid var(--c-line2);font-size:13px;font-weight:500;white-space:nowrap;box-shadow:0 3px 10px rgba(7,29,60,.16)}
.ask{position:relative;flex:none;border-top:1px solid var(--c-line);padding:10px 12px calc(10px + var(--safe-b))}
.sheet.kbd .ask{padding-bottom:10px}
.box{display:flex;align-items:flex-end;gap:6px;border:1px solid var(--c-line2);border-radius:10px;padding:3px;background:#fff}
.clip{width:44px;height:44px;border-radius:8px;display:grid;place-items:center;flex:none;color:var(--c-ink2);transition:background-color .16s,color .16s}.clip:hover{background:var(--c-paper);color:var(--c-navy2)}
.att{display:flex;align-items:center;gap:10px;margin-bottom:8px;padding:6px 4px 6px 8px;border:1px solid var(--c-line);border-radius:10px;background:var(--c-paper)}.att img{width:44px;height:44px;object-fit:cover;border-radius:6px;border:1px solid var(--c-line)}.att>svg.i{width:26px;height:26px;margin:4px;color:var(--c-navy2)}
.att div{flex:1;min-width:0;font-size:12.5px;line-height:1.4;color:var(--c-ink2)}.att b{display:block;font-size:14px;font-weight:500;color:var(--c-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.att button{width:44px;height:44px;display:grid;place-items:center;border-radius:8px;flex:none}.att button:hover{background:#e6eaf0}
.me img{display:block;max-width:100%;max-height:170px;border-radius:8px;margin-bottom:7px;background:#fff}.me .fn{display:flex;gap:8px;align-items:center}
.panel.drop-on .log{outline:2px dashed var(--c-navy2);outline-offset:-8px;background:#f4f8fd}

.box:focus-within{border-color:var(--c-navy2);box-shadow:0 0 0 1px var(--c-navy2)}
textarea{flex:1;min-width:0;border:0;outline:0;resize:none;background:none;font:16px/1.45 var(--ff);color:var(--c-ink);padding:10px 0;max-height:120px}
/* Khung ngoài đã đổi viền khi đang gõ, nên ô chữ không cần thêm viền. */
textarea:focus-visible{outline:none}
textarea::placeholder{color:#626977;opacity:1}
.send{width:44px;height:44px;border-radius:6px;display:grid;place-items:center;background:var(--c-red);color:#fff;transition:background-color .16s}
.send:hover:not(:disabled){background:var(--c-red2)}.send:disabled{background:#e9ecf1;color:#626977}.send.stop{background:var(--c-navy)}
.warn{font-size:13px;color:var(--c-red2);padding:0 2px 8px}
.cnt{font-size:12px;color:var(--c-ink2);text-align:right;padding-top:4px}
.toast{position:absolute;left:12px;right:12px;bottom:100%;margin-bottom:10px;background:var(--c-navy);color:#fff;border-radius:6px;display:flex;align-items:center;justify-content:space-between;padding:4px 6px 4px 14px;font-size:14px}
.toast button{min-height:44px;padding:0 12px;font-weight:600;text-decoration:underline;text-underline-offset:3px}.toast :focus-visible{outline-color:#fff}

.ring{position:fixed;z-index:910;pointer-events:none;border:3px solid var(--c-red);border-radius:8px;box-shadow:0 0 0 3px #fff,0 0 0 200vmax rgba(7,29,60,.42);transition:left .3s var(--ez),top .3s var(--ez),width .3s var(--ez),height .3s var(--ez)}
.tip{position:fixed;z-index:911;width:min(320px,calc(100vw - 24px));background:#fff;border-radius:8px;padding:14px 16px 10px;box-shadow:0 10px 30px rgba(7,29,60,.3)}
.tip small{color:var(--c-ink2);font-size:12.5px}.tip p{margin:2px 0 10px}
.tip div{display:flex;justify-content:flex-end;gap:6px}
.tip button{min-height:44px;padding:0 14px;border-radius:6px;font-weight:600;color:var(--c-navy2)}.tip button:hover{background:var(--c-paper)}
.tip .go{background:var(--c-red);color:#fff}.tip .go:hover{background:var(--c-red2)}

@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition:none!important}}
@media (forced-colors:active){.ring{border-color:Highlight}.fab,.send,.act{border:1px solid ButtonText}}
`;
