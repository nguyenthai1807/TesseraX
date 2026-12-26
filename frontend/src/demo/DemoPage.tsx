import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DirectionMode, Lang } from '../types/cutting';
import { num, pick, say } from '../i18n/text';
import { DEMO_DATASET, FABRIC_W, LAYERS, MARKERS, MODES, TOTAL_SHIRTS } from './garment';
import { cutCount, layerCount, MarkerThumb, nestCount, SCENES, shirtCount, Stage, type SceneId } from './Stage';
import { STEP_LABEL, STORIES, TERM, WHO, type Story } from './story';
import '../styles/demo.css';

interface DemoPageProps {
  lang: Lang;
  /** Opens the studio with this direction mode already chosen */
  onTryMode: (mode: DirectionMode) => void;
  /** Factory scenarios on the real sample files, at #demo-cases */
  cases: React.ReactNode;
}

const CASES = '#demo-cases';
const storyFromHash = () => {
  const n = /^#demo-([1-3])$/.exec(window.location.hash);
  return n ? Number(n[1]) - 1 : null;
};
const goTo = (index: number | null) => {
  window.location.hash = index === null ? 'demo' : `demo-${index + 1}`;
};
const useReducedMotion = () => {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return reduced;
};

const PlayIcon: React.FC<{ paused: boolean }> = ({ paused }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    {paused ? <path d="M4 2.5v11l9-5.5z" /> : <path d="M3.5 2.5h3.2v11H3.5zM9.3 2.5h3.2v11H9.3z" />}
  </svg>
);

export const DemoPage: React.FC<DemoPageProps> = ({ lang, onTryMode, cases }) => {
  const [index, setIndex] = useState(storyFromHash);
  const [showCases, setShowCases] = useState(() => window.location.hash === CASES);
  useEffect(() => {
    const on = () => {
      setIndex(storyFromHash());
      setShowCases(window.location.hash === CASES);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (showCases) return <main className="main-content">{cases}</main>;
  return (
    <main className="cd-page">
      {index === null ? <Picker lang={lang} /> : <Player key={index} index={index} lang={lang} onTryMode={onTryMode} />}
    </main>
  );
};

const Picker: React.FC<{ lang: Lang }> = ({ lang }) => {
  const L = pick(lang);
  return (
    <>
      <header className="cd-head">
        <h1>{L('Từ cuộn vải đến chiếc áo hoàn chỉnh', 'From a Roll of Fabric to Finished Garments')}</h1>
        <p>
          {L(
            'TesseraX tự động sắp xếp các chi tiết áo lên khổ vải sao cho ít hao hụt nhất. Cùng một đơn hàng 30 chiếc áo, ba loại chất liệu dưới đây đòi hỏi ba quy tắc sắp xếp khác nhau — mỗi mô phỏng chỉ mất khoảng 1 phút.',
            'TesseraX automatically arranges garment pieces across the fabric width to minimise waste. For the same 30-shirt order, these three fabric types require three different layout rules — each guided walkthrough takes about 1 minute.'
          )}
        </p>
      </header>
      <div className="cd-picker">
        {STORIES.map((s, i) => (
          <button key={s.mode} type="button" className="cd-choice" onClick={() => goTo(i)}>
            <MarkerThumb mode={s.mode} />
            <span className="cd-choice-body">
              <span className="cd-choice-fabric">{say(lang, s.fabric)}</span>
              <strong>{L('Mô phỏng', 'Demo')} {i + 1}: {say(lang, s.name)}</strong>
              <span>{say(lang, s.hook)}</span>
              <span className="cd-choice-go"><PlayIcon paused /> {L('Xem mô phỏng', 'Watch demo')}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="cd-note">
        {L(
          'Đây là ba chế độ canh vải tiêu chuẩn có sẵn trong TesseraX. Mũi tên chỉ về phía cổ áo; màu đỏ đánh dấu chi tiết đã xoay 180°.',
          'These are the three standard fabric-grain modes built into TesseraX. Arrows point towards the collar; red highlights pieces rotated 180°.'
        )}
      </p>
      <div className="cd-more">
        <p>{L('Đã nắm rõ nguyên lý cắt vải? Xem tiếp 3 tình huống xưởng may thực tế trên đơn hàng mẫu doanh nghiệp.', 'Ready for the real factory floor? Explore 3 real-world garment factory scenarios on industrial orders.')}</p>
        <button type="button" className="btn" onClick={() => { window.location.hash = CASES; }}>{L('Xem tình huống xưởng may thực tế', 'Explore factory scenarios')}</button>
      </div>
    </>
  );
};

const Player: React.FC<{ index: number; lang: Lang; onTryMode: (mode: DirectionMode) => void }> = ({ index, lang, onTryMode }) => {
  const L = pick(lang);
  const story = STORIES[index];
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [t, setT] = useState(0);
  /** auto: go on to the next step by itself. running: the picture of this step is moving. */
  const [auto, setAuto] = useState(!reduced);
  const [running, setRunning] = useState(true);
  const [ended, setEnded] = useState(false);
  const clock = useRef(0);
  const scene = SCENES[step];
  const last = step === SCENES.length - 1;

  const show = useCallback((next: number) => {
    clock.current = 0;
    setT(0);
    setStep(next);
    setRunning(true);
    setEnded(false);
  }, []);

  const finishStep = useCallback(() => {
    setRunning(false);
    if (last) {
      setEnded(true);
      setAuto(false);
    } else if (auto) show(step + 1);
  }, [auto, last, show, step]);

  useEffect(() => {
    if (!running) return;
    if (reduced) {
      if (!auto) return;
      const id = window.setTimeout(finishStep, scene.ms);
      return () => window.clearTimeout(id);
    }
    let raf = 0;
    let before = performance.now();
    const tick = (now: number) => {
      // A hidden tab pauses the frames; do not jump ahead when it comes back
      clock.current = Math.min(scene.ms, clock.current + Math.min(100, now - before));
      before = now;
      setT(clock.current);
      if (clock.current >= scene.ms) finishStep();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, reduced, auto, scene.ms, finishStep]);

  const moving = running && (auto || !reduced);
  const togglePlay = () => {
    if (moving) {
      setRunning(false);
      setAuto(false);
    } else if (ended) {
      setAuto(true);
      show(0);
    } else {
      setAuto(true);
      if (!reduced && clock.current >= scene.ms) show(step + 1);
      else setRunning(true);
    }
  };
  const move = (by: number) => {
    const next = step + by;
    if (next < 0) return;
    if (next >= SCENES.length) {
      setRunning(false);
      setEnded(true);
      clock.current = scene.ms;
      setT(scene.ms);
      return;
    }
    show(next);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
    else return;
    e.preventDefault();
  };

  const shownT = reduced ? scene.ms : t;
  const beat = story.beats[scene.id];
  const term = TERM[scene.id];
  const total = MARKERS[story.mode].pieces.length;

  return (
    <>
      <header className="cd-head compact">
        <div>
          <span className="cd-fabric">{say(lang, story.fabric)}</span>
          <h1>{L('Mô phỏng', 'Demo')} {index + 1}: {say(lang, story.name)}</h1>
        </div>
        <nav aria-label={L('Chọn demo khác', 'Choose another demo')}>
          {STORIES.map((s, i) => (
            <button key={s.mode} type="button" className="cd-pill" aria-current={i === index ? 'true' : undefined} onClick={() => goTo(i)}>
              {i + 1}. {say(lang, s.name)}
            </button>
          ))}
        </nav>
      </header>

      <section className="cd-player" onKeyDown={onKey} aria-label={L('Trình phát demo', 'Demo player')}>
        <div className="cd-screen">
          <Stage mode={story.mode} scene={scene.id} t={shownT} lang={lang} label={say(lang, beat.title)} />
          <div className="cd-controls">
            <button type="button" className="btn" onClick={() => (ended ? show(step) : move(-1))} disabled={step === 0 && !ended}>{L('Lùi', 'Back')}</button>
            <button type="button" className="btn btn-navy cd-play" onClick={togglePlay}>
              <PlayIcon paused={!moving} /> {moving ? L('Tạm dừng', 'Pause') : ended ? L('Xem lại', 'Replay') : L('Phát', 'Play')}
            </button>
            <button type="button" className="btn" onClick={() => move(1)} disabled={ended}>{last ? L('Kết thúc', 'Finish') : L('Tiếp', 'Next')}</button>
          </div>
        </div>

        <div className="cd-side">
          <ol className="cd-steps">
            {SCENES.map((s, i) => (
              <li key={s.id}>
                <button type="button" onClick={() => show(i)} aria-current={i === step ? 'step' : undefined} aria-label={`${i + 1}. ${say(lang, STEP_LABEL[s.id])}`}>
                  <span className="cd-track"><span style={{ transform: `scaleX(${ended || i < step ? 1 : i === step ? shownT / s.ms : 0})` }} /></span>
                  <span className="cd-step-name">{say(lang, STEP_LABEL[s.id])}</span>
                </button>
              </li>
            ))}
          </ol>

          {ended ? (
            <Ending story={story} index={index} lang={lang} onTryMode={onTryMode} />
          ) : (
            <>
              <div className="cd-say" key={scene.id} aria-live="polite">
                <span className="cd-who">{L('Bước', 'Step')} {step + 1}/{SCENES.length} · {say(lang, WHO[scene.id])}</span>
                <h2>{say(lang, beat.title)}</h2>
                <p>{say(lang, beat.body)}</p>
              </div>
              <Facts scene={scene.id} story={story} t={shownT / 1000} total={total} lang={lang} />
              <p className="cd-term"><strong>{say(lang, term.word)}</strong>: {say(lang, term.means)}</p>
            </>
          )}
        </div>
      </section>
      <p className="cd-note">
        {L(
          'Áo và đơn hàng là ví dụ minh họa, sơ đồ được xếp sẵn. Mọi con số tính từ chính hình đang hiển thị, bằng công thức của phần mềm.',
          'The shirt and the order are examples and the layouts were prepared in advance. Every figure is calculated from the drawing on screen with the software’s own formulas.'
        )}
      </p>
    </>
  );
};

/** What goes into the software and what comes out, next to the matching moment in the picture. */
const Facts: React.FC<{ scene: SceneId; story: Story; t: number; total: number; lang: Lang }> = ({ scene, story, t, total, lang }) => {
  const L = pick(lang);
  const { marker, metrics, pieces, valid } = MARKERS[story.mode];
  const sizes = Object.entries(DEMO_DATASET.order);
  const row = (label: string, value: React.ReactNode) => (
    <div className="cd-row" key={label}><dt>{label}</dt><dd>{value}</dd></div>
  );
  if (scene === 'order')
    return (
      <dl className="cd-facts">
        {sizes.map(([s, n]) => row(`${L('Áo cỡ', 'Size')} ${s}`, `${num(lang, n)} ${L('chiếc', 'shirts')}`))}
        {row(L('Tổng cộng', 'Total'), `${num(lang, TOTAL_SHIRTS)} ${L('chiếc', 'shirts')}`)}
      </dl>
    );
  if (scene === 'fabric')
    return (
      <dl className="cd-facts">
        {row(L('Loại vải', 'Fabric'), say(lang, story.fabric))}
        {row(L('Bề ngang khổ vải', 'Fabric width'), `${num(lang, FABRIC_W / 1000, 1)} m (${L('Cố định', 'Fixed')})`)}
        {row(L('Chiều dài sử dụng', 'Length used'), L('Càng ngắn càng tiết kiệm vải', 'Shorter length saves more fabric'))}
      </dl>
    );
  if (scene === 'rule')
    return (
      <div className="cd-facts" role="group" aria-label={L('Chế độ chọn trong phần mềm', 'Mode chosen in the software')}>
        {STORIES.map((s) => (
          <div key={s.mode} className={`cd-mode ${s.mode === story.mode ? 'on' : ''}`}>
            <i aria-hidden="true" />
            <span><strong>{say(lang, s.name)}</strong>{s.mode === story.mode && <em>{say(lang, s.ruleShort)}</em>}</span>
          </div>
        ))}
      </div>
    );
  if (scene === 'nest') {
    const n = nestCount(t, total);
    const placed = [...pieces].sort((a, b) => a.maxX - b.maxX).slice(0, n);
    const len = placed.reduce((m, p) => Math.max(m, p.maxX), 0);
    const eff = len ? (placed.reduce((a, p) => a + p.area, 0) / (len * FABRIC_W)) * 100 : 0;
    const flipped = placed.filter((p) => p.rotation).length;
    return (
      <dl className="cd-facts">
        {row(L('Đã xếp', 'Placed'), `${n}/${total} ${L('mảnh', 'pieces')}`)}
        {row(L('Đã xoay 180°', 'Turned 180°'), `${flipped} ${L('mảnh', flipped === 1 ? 'piece' : 'pieces')}`)}
        {row(L('Đoạn vải cần dùng', 'Fabric length needed'), `${num(lang, len / 1000, 2)} m`)}
        {row(L('Vải thành áo', 'Fabric used in shirts'), `${num(lang, eff, 1)}%`)}
      </dl>
    );
  }
  if (scene === 'cut')
    return (
      <dl className="cd-facts">
        {row(L('Đã trải', 'Stacked'), `${layerCount(t)}/${LAYERS} ${L('lớp', 'layers')}`)}
        {row(L('Đã cắt', 'Cut'), `${cutCount(t, total)}/${total} ${L('mảnh', 'pieces')}`)}
        {row(L('Mỗi lần cắt', 'Each cut'), L(`${LAYERS} mảnh giống nhau`, `${LAYERS} identical pieces`))}
        {row(L('Phép tính', 'The maths'), L(`${marker.totalSetsOnMarker} áo × ${LAYERS} lớp = ${TOTAL_SHIRTS} áo`, `${marker.totalSetsOnMarker} shirts × ${LAYERS} layers = ${TOTAL_SHIRTS}`))}
      </dl>
    );
  return (
    <dl className="cd-facts">
      {row(L('Áo đã có', 'Shirts made'), `${shirtCount(t)}/${TOTAL_SHIRTS}`)}
      {row(L('Tổng vải đã dùng', 'Fabric used'), `${num(lang, metrics.totalFabricUsedM, 1)} m`)}
      {row(L('Vải thành áo', 'Fabric used in shirts'), `${num(lang, metrics.overallEfficiencyPct, 1)}%`)}
      {valid && row(L('Kiểm định', 'Verification'), <span className="cd-ok">✓ {L('Đủ chi tiết, không chồng lấn', 'Complete, zero overlaps')}</span>)}
    </dl>
  );
};

const Ending: React.FC<{ story: Story; index: number; lang: Lang; onTryMode: (mode: DirectionMode) => void }> = ({ story, index, lang, onTryMode }) => {
  const L = pick(lang);
  const next = (index + 1) % STORIES.length;
  const used = MODES.map((m) => MARKERS[m].metrics.totalFabricUsedM);
  const most = Math.max(...used);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  return (
    <div className="cd-end" ref={box} tabIndex={-1}>
      <h2>{L('Cùng 30 áo, mỗi kiểu tốn bao nhiêu vải?', 'Same 30 shirts: how much fabric does each way use?')}</h2>
      <ul>
        {STORIES.map((s, i) => (
          <li key={s.mode} className={s.mode === story.mode ? 'on' : ''}>
            <span>{say(lang, s.name)}</span>
            <strong>{num(lang, used[i], 1)} m</strong>
            <span className="cd-bar"><span style={{ width: `${(used[i] / most) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
      <p>
        {L(
          'Số liệu của riêng ví dụ này. Áo khác, vải khác sẽ cho kết quả khác. Loại vải quyết định được dùng kiểu nào, còn TesseraX lo phần xếp cho khít.',
          'These figures are for this example only; other garments and fabrics give other results. The fabric decides which way is allowed, and TesseraX takes care of fitting the pieces.'
        )}
      </p>
      <div className="cd-end-actions">
        <button type="button" className="btn btn-primary" onClick={() => goTo(next)}>{L('Xem mô phỏng', 'Watch Demo')} {next + 1}: {say(lang, STORIES[next].name)}</button>
        <button type="button" className="btn" onClick={() => onTryMode(story.mode)}>{L('Áp dụng chế độ này ngay', 'Try this mode in Studio')}</button>
      </div>
    </div>
  );
};
