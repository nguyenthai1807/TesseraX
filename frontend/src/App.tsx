import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveTab,
  CuttingPlanOption,
  DirectionMode,
  InputDataset,
  Lang,
  MarkerSummary,
  OutputJson,
  PlanConstraints,
  ThemeMode,
  UIPlacement,
} from './types/cutting';
import { Header, type NavSectionId } from './components/Header';
import { FabricPhysicsBg } from './components/FabricPhysicsBg';
import { LandingPage } from './components/LandingPage';
import { TrustShowcase } from './components/TrustShowcase';
import { DemoPage } from './demo/DemoPage';
import { DownloadPage } from './components/DownloadPage';
import {
  OFFICIAL_SAMPLES,
  OrderInputPanel,
  type BatchQueueItem,
  type SampleItem,
} from './components/OrderInputPanel';
import { PlanComparison } from './components/PlanComparison';
import { CadViewer } from './components/CadViewer';
import { RatioNestingPanel } from './components/RatioNestingPanel';
import { ExportAndChecklist } from './components/ExportAndChecklist';
import { ChatSlot, type TessyStatusEvent, type TessyStatusKind } from './components/ChatSlot';
import { PrintReport } from './components/PrintReport';
import { LiveNestingSimulator } from './components/LiveNestingSimulator';
import { InteractiveDemoShowcase } from './components/InteractiveDemoShowcase';
import { SiteFooter } from './components/SiteFooter';
import {
  buildOptionsFromOutputJson,
  checkBackendHealth,
  fetchFinalDatasetBundle,
  fetchQualifyingIndex,
  fetchQualifyingSet,
  nestSingleMarkerRemote,
  renestLockedRemote,
  solveCuttingPlan,
  solveCuttingPlanDeepJob,
  SolverRefusalError,
  type BackendHealth,
  type QualifyingRecord,
} from './services/apiClient';
import { packMarkerInWorker } from './services/engineWorker';
import { scanJsonSecurity, type SecurityScanReport } from './services/securityScanner';
import { soundEngine } from './services/soundEngine';
import {
  buildMarkerSummary,
  computeEightMetrics,
  markersToOutputJson,
} from './engine/cuttingPlan';
import { verifyOutput } from './engine/geometry';
import { LocalError, num, pick, say, type LocalText } from './i18n/text';

const DEFAULT_CONSTRAINTS: PlanConstraints = {
  maxLayers: null,
  maxSetsPerMarker: null,
  maxMarkerLengthMm: null,
  directionMode: 'free_180',
  pieceRotOverrides: {},
};

const LANG_KEY = 'tesserax-lang';
const savedLang = (): Lang => {
  try {
    return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'vi';
  } catch {
    return 'vi';
  }
};

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('tesserax_theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>(savedLang);
  const L = pick(lang);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => soundEngine.isEnabled());
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (window.location.hash.startsWith('#demo')) return 'demo';
    return 'home';
  });
  const [activeNavSection, setActiveNavSection] = useState<NavSectionId>(() =>
    window.location.hash.startsWith('#demo') ? 'demo' : 'home'
  );
  const [dataset, setDataset] = useState<InputDataset | null>(null);
  const [datasetName, setDatasetName] = useState<string>('');
  const [uploadError, setUploadError] = useState<LocalText | null>(null);
  const [statusEvents, setStatusEvents] = useState<TessyStatusEvent[]>([]);
  const statusSeq = useRef(0);
  const [constraints, setConstraints] = useState<PlanConstraints>(DEFAULT_CONSTRAINTS);
  const [solvedConstraints, setSolvedConstraints] = useState<PlanConstraints>(DEFAULT_CONSTRAINTS);
  const [solving, setSolving] = useState(false);
  const [deepProgress, setDeepProgress] = useState<{ elapsedSec: number; limitSec: number; status: string } | null>(null);
  const [solveError, setSolveError] = useState(false);
  const [refusalError, setRefusalError] = useState<{ status: string; reasons: (LocalText | string)[] } | null>(null);
  const [securityAlert, setSecurityAlert] = useState<SecurityScanReport | null>(null);
  const [solveSource, setSolveSource] = useState<'remote' | 'local' | 'solver_cache' | null>(null);
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const batchResultsRef = useRef<Map<string, { fileName: string; dataset: InputDataset; options: CuttingPlanOption[]; constraints: PlanConstraints }>>(new Map());
  const [packing, setPacking] = useState(false);
  const [showLiveSim, setShowLiveSim] = useState(false);
  const [simRunKey, setSimRunKey] = useState(0);
  const [qualifyingList, setQualifyingList] = useState<QualifyingRecord[]>([]);
  const [qualifyingLoading, setQualifyingLoading] = useState(false);
  const solveJob = useRef<AbortController | null>(null);
  const packJob = useRef<AbortController | null>(null);
  const loadRequest = useRef(0);
  const [options, setOptions] = useState<CuttingPlanOption[]>([]);
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [selectedMarkerId, setSelectedMarkerId] = useState<number>(1);
  const [ratioMarkerPreview, setRatioMarkerPreview] = useState<MarkerSummary | null>(null);
  const [useRemoteApi, setUseRemoteApi] = useState(Boolean(import.meta.env.VITE_BACKEND_EXPECTED));
  const [backend, setBackend] = useState<BackendHealth>({
    connected: Boolean(import.meta.env.VITE_BACKEND_EXPECTED), // hosted build: orders sent during a cold start still wait for the real solver
    engineLabel: 'Client Exact Engine',
    baseUrl: '',
  });

  // Progressive per-block scroll reveal: sections & cards stay hidden off-screen and
  // glide up smoothly only when scrolled into view (never breaking sticky containers).
  useLayoutEffect(() => {
    const selector =
      activeTab === 'demo'
        ? '.cd-choice, .cd-note, .demo-showcase-wrap'
        : [
            '#sec-how .flow-section-head',
            '#sec-how .innate-step-card',
            '#sec-how .innate-terminal-card',
            '#sec-algo .flow-section-head',
            '#sec-algo .algo-explainer-card',
            '#sec-plan .flow-section-head',
            '#sec-plan .card',
            '#sec-ratio .flow-section-head',
            '#sec-ratio .card',
            '#sec-export .flow-section-head',
            '#sec-export .card',
            '#sec-download .flow-section-head',
            '#sec-download .download-card',
            '#sec-trust .flow-section-head',
            '#sec-trust .trust-card',
            '.site-footer',
          ].join(', ');

    const targets = Array.from(document.querySelectorAll<HTMLElement>(selector));
    if (!('IntersectionObserver' in window)) return;

    const vh = window.innerHeight || 900;
    targets.forEach((target) => {
      if (target.classList.contains('is-visible')) return;
      const rect = target.getBoundingClientRect();
      // Only hide elements that are below or near the fold; anything already above fold shows immediately
      if (rect.top > vh * 0.88) {
        target.classList.add('scroll-enter');
      }
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -10% 0px' }
    );

    targets.forEach((target) => {
      if (target.classList.contains('scroll-enter') && !target.classList.contains('is-visible')) {
        observer.observe(target);
      }
    });

    return () => {
      observer.disconnect();
    };
  }, [activeTab, options.length, dataset !== null]);

  // Sync theme attribute on <html> + localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('tesserax_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const handleToggleTheme = () => {
    soundEngine.playStep();
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    soundEngine.setEnabled(next);
    setSoundEnabled(next);
  };

  const navScrollLockRef = useRef(0);

  const SECTION_DOM_IDS: Record<Exclude<NavSectionId, 'demo'>, string> = {
    home: 'sec-home',
    how: 'sec-how',
    algo: 'sec-algo',
    plan: 'sec-plan',
    ratio: 'sec-ratio',
    export: 'sec-export',
    download: 'sec-download',
  };

  const scrollToDomSection = (section: Exclude<NavSectionId, 'demo'>) => {
    navScrollLockRef.current = Date.now() + 800;
    setActiveNavSection(section);
    if (section === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const targetId = SECTION_DOM_IDS[section];
    window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 45);
  };

  const handleSelectNavSection = (sec: NavSectionId) => {
    if (sec === 'demo') {
      window.location.hash = 'demo';
      setActiveTab('demo');
      setActiveNavSection('demo');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (activeTab === 'demo') {
      history.replaceState(null, '', window.location.pathname + window.location.search);
      setActiveTab('home');
    }
    scrollToDomSection(sec);
  };

  const scrollToCadViewer = () => {
    if (activeTab === 'demo') {
      history.replaceState(null, '', window.location.pathname + window.location.search);
      setActiveTab('home');
    }
    setActiveNavSection('plan');
    window.setTimeout(() => {
      document.getElementById('cad-viewer-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const navigateToTab = (tab: ActiveTab) => {
    if (tab === 'demo') {
      handleSelectNavSection('demo');
      return;
    }
    if (tab === 'cad') {
      scrollToCadViewer();
      return;
    }
    handleSelectNavSection(tab as Exclude<NavSectionId, 'demo'>);
  };

  // Scroll-Spy for unified single-page navigation underline (uses true document Y via getBoundingClientRect)
  useEffect(() => {
    if (activeTab === 'demo') {
      setActiveNavSection('demo');
      return;
    }
    const order: Exclude<NavSectionId, 'demo'>[] = ['home', 'how', 'algo', 'plan', 'ratio', 'export', 'download'];
    const onScrollSpy = () => {
      if (Date.now() < navScrollLockRef.current) return;
      const probeY = window.scrollY + window.innerHeight * 0.3;
      let current: Exclude<NavSectionId, 'demo'> = 'home';
      for (const sec of order) {
        const el = document.getElementById(SECTION_DOM_IDS[sec]);
        if (el) {
          const docTop = el.getBoundingClientRect().top + window.scrollY;
          if (docTop <= probeY) {
            current = sec;
          }
        }
      }
      setActiveNavSection(current);
    };
    onScrollSpy();
    window.addEventListener('scroll', onScrollSpy, { passive: true });
    return () => window.removeEventListener('scroll', onScrollSpy);
  }, [activeTab]);

  const selectedOption = options.find((o) => o.id === selectedOptionId) ?? options[0] ?? null;
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = pick(lang)('TesseraX · Giác sơ đồ & Lập kế hoạch cắt', 'TesseraX · Marker Nesting & Cutting Plans');
    document.querySelector('meta[name="description"]')?.setAttribute(
      'content',
      pick(lang)(
        'Xếp sơ đồ cắt và chia bàn trải bốn cỡ S, M, L, XL cho xưởng may.',
        '2D marker nesting and S, M, L, XL cutting plans for garment factories.'
      )
    );
  }, [lang]);
  const changeLang = (next: Lang) => {
    setLang(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // Private mode: the choice lasts until reload
    }
  };
  // #demo, #demo-1..3 and #demo-cases are links that can be shared; other screens have no address of their own
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.startsWith('#demo')) setActiveTab('demo');
      else if (!window.location.hash) setActiveTab((tab) => (tab === 'demo' ? 'home' : tab));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    const inDemo = window.location.hash.startsWith('#demo');
    if (activeTab === 'demo' && !inDemo) window.location.hash = 'demo';
    if (activeTab !== 'demo' && inDemo) history.replaceState(null, '', window.location.pathname + window.location.search);
  }, [activeTab]);
  const tryDirectionMode = (mode: DirectionMode) => {
    const next = { ...constraints, directionMode: mode };
    setConstraints(next);
    handleSelectNavSection('plan');
    if (dataset) runSolveFor(dataset, next);
  };
  const pushTessyStatus = (
    kind: TessyStatusKind,
    title: LocalText,
    detail?: LocalText,
    action?: { label: LocalText; onAction: () => void }
  ) => {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    const ev: TessyStatusEvent = {
      id: ++statusSeq.current,
      kind,
      title,
      detail,
      timestamp: ts,
      actionLabel: action?.label,
      onAction: action?.onAction,
    };
    setStatusEvents((prev) => [ev, ...prev].slice(0, 12));
  };

  const requestHelp = (code?: 'BAD_FILE' | 'MISSING_PIECE' | 'OVERLAP' | 'OUT_OF_FABRIC', question?: string) => {
    if (code === 'BAD_FILE') {
      pushTessyStatus(
        'error',
        { vi: 'Tệp rập chưa đúng định dạng', en: 'Invalid pattern file format' },
        uploadError ?? { vi: 'Vui lòng chọn tệp JSON có đủ các trường W, order và pieces.', en: 'Please choose a JSON file with W, order, and pieces.' }
      );
      return;
    }
    if (code === 'OVERLAP' || code === 'MISSING_PIECE' || code === 'OUT_OF_FABRIC') {
      pushTessyStatus(
        'warning',
        { vi: 'Cảnh báo kiểm định sơ đồ', en: 'Marker validation alert' },
        {
          vi:
            code === 'OVERLAP'
              ? 'Phát hiện chi tiết chồng lấn > 0,01 mm. Hãy kéo tách chi tiết hoặc bấm Xếp lại phần còn lại.'
              : code === 'OUT_OF_FABRIC'
                ? 'Có chi tiết vượt ngoài khổ vải W hoặc chiều dài bàn cắt. Hãy kéo vào trong khung vải.'
                : 'Thiếu chi tiết so với đơn hàng. Hãy bấm Khôi phục sơ đồ hoặc chạy lại kế hoạch cắt.',
          en:
            code === 'OVERLAP'
              ? 'Overlap > 0.01 mm detected. Drag the piece apart or click Re-nest remaining.'
              : code === 'OUT_OF_FABRIC'
                ? 'A piece extends outside the fabric width or table length. Drag it back inside.'
                : 'Some order pieces are missing. Click Reset marker or re-run the cutting plan.',
        }
      );
      return;
    }
    pushTessyStatus(
      'info',
      { vi: 'Thông báo trạng thái', en: 'Status notice' },
      question ? { vi: question, en: question } : { vi: 'Hệ thống sẵn sàng nhận tệp rập và xếp sơ đồ cắt.', en: 'System ready to load patterns and nest markers.' }
    );
  };

  useEffect(() => {
    checkBackendHealth().then((h) => {
      setBackend(h);
      if (h.connected) setUseRemoteApi(true);
    });
    fetchQualifyingIndex().then((list) => {
      if (list.length > 0) setQualifyingList(list);
    });
    // Keep workspace empty until the user uploads a file or clicks a sample order
  }, []);

  /** Supports BOTH Final Round JSON ({ W, order, pieces }) AND Qualifying Round JSON ({ placements: [...] }) */
  const parseAndValidateJson = (
    raw: unknown
  ): { dataset: InputDataset; verifiedOutput?: OutputJson } => {
    if (!raw || typeof raw !== 'object') {
      throw new LocalError({ vi: 'File JSON không hợp lệ.', en: 'The JSON file is not valid.' });
    }
    const obj = raw as Record<string, unknown>;

    // Case 1: Standard Final Round schema { W, order, pieces }
    if (typeof obj.W === 'number' && obj.W > 0 && obj.order && Array.isArray(obj.pieces)) {
      if (obj.pieces.length === 0) {
        throw new LocalError({ vi: 'Thiếu danh sách chi tiết pieces.', en: 'The pieces list is missing.' });
      }
      return { dataset: raw as InputDataset };
    }

    // Case 2: Qualifying Round schema { placements: [{ set_id, piece_id, vertices }] }
    if (Array.isArray(obj.placements) && obj.placements.length > 0) {
      const rawPls = obj.placements as {
        set_id?: number;
        size?: string;
        piece_id?: string;
        vertices?: [number, number][];
      }[];
      const setIds = Array.from(new Set(rawPls.map((p) => Number(p.set_id ?? 1)))).sort((a, b) => a - b);
      const firstSet = setIds[0] ?? 1;
      const counts = new Map<string, number>();
      const vertsMap = new Map<string, [number, number][]>();

      for (const p of rawPls) {
        if (Number(p.set_id ?? 1) !== firstSet || !Array.isArray(p.vertices) || p.vertices.length < 3) continue;
        const pid = String(p.piece_id ?? 'piece');
        counts.set(pid, (counts.get(pid) ?? 0) + 1);
        if (!vertsMap.has(pid)) {
          let minX = Infinity;
          let minY = Infinity;
          for (const [x, y] of p.vertices) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
          }
          vertsMap.set(
            pid,
            p.vertices.map(([x, y]) => [Number((x - minX).toFixed(3)), Number((y - minY).toFixed(3))])
          );
        }
      }

      const pieces = Array.from(counts.entries()).map(([id, quantity]) => ({
        id,
        size: 'M',
        quantity,
        vertices: vertsMap.get(id)!,
      }));

      if (pieces.length === 0) throw new LocalError({ vi: 'File vòng loại không có chi tiết hợp lệ.', en: 'The qualifying file has no valid pieces.' });

      const converted: InputDataset = {
        W: 1500,
        order: { M: Math.max(1, setIds.length) },
        pieces,
      };
      const verifiedOutput: OutputJson = {
        markers: [{ marker_id: 1, spreads: [1] }],
        placements: rawPls.map((p) => ({
          marker_id: 1,
          set_id: Number(p.set_id ?? 1),
          size: String(p.size ?? 'M'),
          piece_id: String(p.piece_id ?? 'piece'),
          vertices: p.vertices ?? [],
        })),
      };
      return { dataset: converted, verifiedOutput };
    }

    throw new LocalError({ vi: 'File JSON thiếu trường { W, order, pieces } hoặc { placements }.', en: 'The JSON file has neither { W, order, pieces } nor { placements }.' });
  };

  const cancelSolve = () => {
    if (solveJob.current) {
      pushTessyStatus(
        'info',
        { vi: 'Đã dừng xếp rập', en: 'Nesting cancelled' },
        { vi: 'Tiến trình tính toán kế hoạch cắt đã được hủy.', en: 'The cutting plan calculation was cancelled.' }
      );
    }
    solveJob.current?.abort();
    solveJob.current = null;
    setSolving(false);
  };

  const cancelPack = () => {
    packJob.current?.abort();
    packJob.current = null;
    setPacking(false);
  };

  const runSolveFor = async (
    ds: InputDataset,
    cons: PlanConstraints,
    launchSim = true,
    precomputedPlan?: { output: OutputJson; label: string } | null,
    notifyStatus = true,
    labelName?: string,
    deepMode = false
  ) => {
    solveJob.current?.abort();
    cancelPack();
    const job = new AbortController();
    solveJob.current = job;
    setSolving(true);
    setDeepProgress(deepMode ? { elapsedSec: 0, limitSec: 300, status: 'queued' } : null);
    setSolveError(false);
    setRefusalError(null);
    setRatioMarkerPreview(null);
    const activeLabel = labelName || datasetName || 'dataset';
    if (notifyStatus) {
      pushTessyStatus(
        'loading',
        deepMode
          ? { vi: 'Đang chạy tối ưu sâu 5 phút…', en: 'Running 5-minute deep optimization…' }
          : { vi: 'Đang xếp rập & tính sơ đồ…', en: 'Nesting markers & planning…' },
        { vi: `Đang tối ưu sơ đồ cắt cho ${activeLabel} (khổ ${ds.W} mm).`, en: `Optimising cutting plan for ${activeLabel} (W = ${ds.W} mm).` }
      );
    }
    if (launchSim) {
      soundEngine.unlock();
      setShowLiveSim(true);
      setSimRunKey((k) => k + 1);
    }
    try {
      const { options: nextOptions, source } = deepMode && useRemoteApi && backend.connected
        ? await solveCuttingPlanDeepJob(
            ds,
            cons,
            300,
            (elapsedSec, limitSec, status) => {
              if (!job.signal.aborted) {
                setDeepProgress({ elapsedSec, limitSec, status });
              }
            },
            job.signal
          )
        : await solveCuttingPlan(
            ds,
            cons,
            useRemoteApi && backend.connected,
            job.signal,
            undefined,
            precomputedPlan
          );
      if (job.signal.aborted) return;
      cancelPack();
      setRatioMarkerPreview(null);
      setSolvedConstraints(cons);
      setSolveSource(source);
      setOptions(nextOptions);
      if (nextOptions.length > 0) {
        const best = nextOptions[0];
        setSelectedOptionId(best.id);
        setSelectedMarkerId(best.markers[0]?.marker_id ?? 1);
        if (notifyStatus) {
          if (best.verification.valid) {
            pushTessyStatus(
              'success',
              { vi: 'Xếp rập hoàn tất!', en: 'Nesting complete!' },
              {
                vi: `${activeLabel} · Hiệu suất ${num('vi', best.metrics.overallEfficiencyPct, 2)}% · Tổng vải ${num('vi', best.metrics.totalFabricUsedM, 2)} m · 0 lỗi kiểm định.`,
                en: `${activeLabel} · Efficiency ${num('en', best.metrics.overallEfficiencyPct, 2)}% · Fabric ${num('en', best.metrics.totalFabricUsedM, 2)} m · 0 errors.`,
              },
              { label: { vi: 'Xem bản vẽ sơ đồ', en: 'View marker layout' }, onAction: () => navigateToTab('cad') }
            );
          } else {
            pushTessyStatus(
              'warning',
              { vi: 'Xếp rập xong — cần kiểm tra lỗi', en: 'Nesting finished with warnings' },
              {
                vi: `Phát hiện ${best.verification.errors.length} lỗi kiểm định trên ${activeLabel}.`,
                en: `Found ${best.verification.errors.length} validation error(s) on ${activeLabel}.`,
              },
              { label: { vi: 'Kiểm tra sơ đồ', en: 'Inspect layout' }, onAction: () => navigateToTab('cad') }
            );
          }
        }
      }
    } catch (err) {
      if (!job.signal.aborted) {
        setShowLiveSim(false);
        if (err instanceof SolverRefusalError) {
          setOptions([]);
          setRefusalError({ status: err.status, reasons: err.reasons });
          setSolveSource('remote');
          if (notifyStatus) {
            pushTessyStatus(
              'error',
              {
                vi:
                  err.status === 'TIMEOUT_300S' || err.status === 'TIMEOUT'
                    ? 'Đã ngắt tại giới hạn 300s'
                    : `Chưa xếp được (${err.status})`,
                en:
                  err.status === 'TIMEOUT_300S' || err.status === 'TIMEOUT'
                    ? 'Stopped at 300s limit'
                    : `Solver refused (${err.status})`,
              },
              {
                vi: err.reasons.map((r) => (typeof r === 'string' ? r : say('vi', r))).join(' · '),
                en: err.reasons.map((r) => (typeof r === 'string' ? r : say('en', r))).join(' · '),
              }
            );
          }
        } else {
          console.error(err);
          setSolveError(true);
          if (notifyStatus) {
            pushTessyStatus(
              'error',
              { vi: 'Lỗi khi xếp rập', en: 'Nesting failed' },
              { vi: 'Không tính được kế hoạch cắt. Vui lòng kiểm tra dữ liệu và giới hạn.', en: 'Could not calculate the cutting plan. Please check data and limits.' }
            );
          }
        }
      }
    } finally {
      if (solveJob.current === job) {
        solveJob.current = null;
        setSolving(false);
        setDeepProgress(null);
      }
    }
  };

  const openDataset = async (
    raw: unknown,
    name: string,
    autoSolve: boolean,
    launchSim = true,
    precomputedPlan?: { output: OutputJson; label: string } | null,
    notifyStatus = true
  ) => {
    const parsed = parseAndValidateJson(raw);
    cancelSolve();
    cancelPack();
    setOptions([]);
    setRatioMarkerPreview(null);
    const cons = { ...constraints, pieceRotOverrides: {} };
    setConstraints(cons);
    setDataset(parsed.dataset);
    setDatasetName(name);

    const totalPcs = Object.values(parsed.dataset.order).reduce((a, b) => a + b, 0);
    if (notifyStatus) {
      pushTessyStatus(
        'success',
        { vi: 'Đã thêm tệp rập thành công', en: 'Pattern file loaded' },
        {
          vi: `${name} · Khổ ${parsed.dataset.W} mm · ${parsed.dataset.pieces.length} mẫu chi tiết (${totalPcs} bộ).`,
          en: `${name} · W = ${parsed.dataset.W} mm · ${parsed.dataset.pieces.length} piece defs (${totalPcs} sets).`,
        }
      );
    }

    const pre =
      precomputedPlan ??
      (parsed.verifiedOutput
        ? { output: parsed.verifiedOutput, label: 'Verified Qualifying Layout' }
        : null);

    if (autoSolve) await runSolveFor(parsed.dataset, cons, launchSim, pre, notifyStatus, name);
  };

  const loadSample = async (sample: SampleItem, autoSolve = true, launchSim = true) => {
    setUploadError(null);
    const request = ++loadRequest.current;
    try {
      const bundle = await fetchFinalDatasetBundle(sample.id);
      if (request !== loadRequest.current) return;
      const pre = bundle.cachedOutput
        ? { output: bundle.cachedOutput, label: bundle.bestPlanName || 'TesseraX Optimal' }
        : null;
      await openDataset(bundle.dataset, sample.label, autoSolve, launchSim, pre, launchSim);
    } catch (err) {
      const errTxt = err instanceof LocalError ? err.text : { vi: 'Lỗi đọc bộ dữ liệu mẫu.', en: 'The sample dataset could not be read.' };
      setUploadError(errTxt);
      pushTessyStatus('error', { vi: 'Lỗi nạp đơn hàng mẫu', en: 'Failed to load sample' }, errTxt);
    }
  };

  const handleLoadQualifyingSet = async (sid: number) => {
    setUploadError(null);
    setQualifyingLoading(true);
    const request = ++loadRequest.current;
    try {
      const data = await fetchQualifyingSet(sid);
      if (request !== loadRequest.current) return;
      cancelSolve();
      cancelPack();
      setRatioMarkerPreview(null);
      const cons: PlanConstraints = { ...DEFAULT_CONSTRAINTS, directionMode: 'free_180' };
      setConstraints(cons);
      setSolvedConstraints(cons);
      setDataset(data.dataset);
      setDatasetName(data.file);

      // Build verified Qualifying option directly from outputs/000_999/set_XXXXXX.json so all 1,000 sets open instantaneously with their true optimal layout + live simulation!
      const verifiedOpt = buildOptionsFromOutputJson(
        data.dataset,
        cons,
        data.verifiedOutput,
        `qualifying_${sid}`,
        {
          vi: `Vòng loại #${String(sid).padStart(3, '0')} · Đã kiểm định (${num('vi', data.meta?.util ?? 80, 2)}%)`,
          en: `Qualifying #${String(sid).padStart(3, '0')} · Verified (${num('en', data.meta?.util ?? 80, 2)}%)`,
        },
        'Qualifying 000–999 · Verified',
        {
          vi: `Sơ đồ tối ưu đã kiểm định 100% hợp lệ (${data.meta?.n ?? data.dataset.order.M}/${data.meta?.n_upper ?? '?'} bộ · min_gap ${data.meta?.min_gap ?? 1.0} mm).`,
          en: `Optimised marker, checked and 100% valid (${data.meta?.n ?? data.dataset.order.M}/${data.meta?.n_upper ?? '?'} sets · min_gap ${data.meta?.min_gap ?? 1.0} mm).`,
        },
        120,
        true,
        {
          n: data.meta?.n ?? data.dataset.order.M ?? 1,
          n_upper: data.meta?.n_upper ?? data.dataset.order.M ?? 1,
          min_gap: data.meta?.min_gap ?? 1.0,
          util: data.meta?.util ?? 80,
        }
      );
      setOptions([verifiedOpt]);
      setSelectedOptionId(verifiedOpt.id);
      setSelectedMarkerId(1);
      soundEngine.unlock();
      setShowLiveSim(true);
      setSimRunKey((k) => k + 1);
    } catch (err) {
      setUploadError(
        err instanceof LocalError
          ? err.text
          : {
              vi: err instanceof Error ? err.message : 'Không tải được bộ dữ liệu vòng loại.',
              en: err instanceof Error ? err.message : 'Could not load qualifying dataset.',
            }
      );
    } finally {
      setQualifyingLoading(false);
    }
  };

  const handleTestMaliciousDemo = async () => {
    setUploadError(null);
    setRefusalError(null);
    try {
      const res = await fetch('/samples/DEMO_MALICIOUS_TEST.json');
      const rawText = await res.text();
      const report = scanJsonSecurity(rawText, 'DEMO_MALICIOUS_TEST.json');
      setSecurityAlert(report);
      if (!report.safe) {
        pushTessyStatus(
          'error',
          { vi: 'Phát hiện mã độc trong tệp JSON!', en: 'Malicious JSON payload detected!' },
          {
            vi: `Phát hiện ${report.threats.length} mối đe dọa (${report.threats.map((t) => t.code).join(', ')}) trong DEMO_MALICIOUS_TEST.json. Tệp đã được cách ly an toàn.`,
            en: `Detected ${report.threats.length} threats (${report.threats.map((t) => t.code).join(', ')}) in DEMO_MALICIOUS_TEST.json. File safely quarantined.`,
          }
        );
      }
    } catch {
      // ignore
    }
  };

  const handleUploadFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setSecurityAlert(null);
    if (files.length === 1) {
      const file = files[0];
      setUploadError(null);
      setRefusalError(null);
      const request = ++loadRequest.current;
      try {
        const text = await file.text();
        if (request !== loadRequest.current) return;
        const secReport = scanJsonSecurity(text, file.name);
        if (!secReport.safe) {
          setSecurityAlert(secReport);
          pushTessyStatus(
            'error',
            { vi: `Phát hiện mã độc trong ${file.name}`, en: `Malicious payload detected in ${file.name}` },
            {
              vi: `Phát hiện ${secReport.threats.length} mối đe dọa (${secReport.threats.map((t) => t.code).join(', ')}). Đã cách ly trước khi xử lý.`,
              en: `Detected ${secReport.threats.length} threat(s) (${secReport.threats.map((t) => t.code).join(', ')}). Quarantined before execution.`,
            }
          );
          return;
        }
        let raw: unknown;
        try {
          raw = JSON.parse(text.replace(/^\uFEFF/, ''));
        } catch {
          throw new LocalError({ vi: 'File không phải JSON hợp lệ.', en: 'The file is not valid JSON.' });
        }
        await openDataset(raw, file.name, true, true, null, true);
      } catch (err) {
        const errTxt = err instanceof LocalError ? err.text : { vi: 'File JSON không đúng định dạng BTC.', en: 'The JSON file does not have the required format.' };
        setUploadError(errTxt);
        pushTessyStatus(
          'error',
          { vi: `Lỗi nạp tệp ${file.name}`, en: `Failed to load ${file.name}` },
          errTxt
        );
      }
      return;
    }

    // Multi-file sequential batch queue (100% CPU per file, zero efficiency loss!)
    setUploadError(null);
    setRefusalError(null);
    cancelSolve();
    const request = ++loadRequest.current;
    batchResultsRef.current.clear();
    const initialItems: BatchQueueItem[] = files.map((f, idx) => ({
      id: `batch_${Date.now()}_${idx}`,
      fileName: f.name,
      status: 'queued',
    }));
    setBatchQueue(initialItems);
    const cons = { ...constraints, pieceRotOverrides: {} };

    const batchAbort = new AbortController();
    solveJob.current = batchAbort;

    for (let i = 0; i < files.length; i++) {
      if (request !== loadRequest.current || batchAbort.signal.aborted) break;
      const file = files[i];
      const itemId = initialItems[i].id;
      setBatchQueue((prev) => prev.map((it) => (it.id === itemId ? { ...it, status: 'running' } : it)));
      try {
        const text = await file.text();
        const secReport = scanJsonSecurity(text, file.name);
        if (!secReport.safe) {
          setSecurityAlert(secReport);
          setBatchQueue((prev) =>
            prev.map((it) =>
              it.id === itemId
                ? { ...it, status: 'refused', reason: `🛡 SECURITY_BLOCKED (${secReport.threats.length})` }
                : it
            )
          );
          continue;
        }
        const raw = JSON.parse(text.replace(/^\uFEFF/, ''));
        const parsed = parseAndValidateJson(raw);
        setDataset(parsed.dataset);
        setDatasetName(file.name);
        setSolving(true);
        const { options: nextOptions, source } = await solveCuttingPlan(
          parsed.dataset,
          cons,
          useRemoteApi && backend.connected,
          batchAbort.signal
        );
        if (request !== loadRequest.current) break;
        setSolveSource(source);
        batchResultsRef.current.set(itemId, {
          fileName: file.name,
          dataset: parsed.dataset,
          options: nextOptions,
          constraints: cons,
        });
        const best = nextOptions[0];
        if (best) {
          setOptions(nextOptions);
          setSolvedConstraints(cons);
          setSelectedOptionId(best.id);
          setSelectedMarkerId(best.markers[0]?.marker_id ?? 1);
          setBatchQueue((prev) =>
            prev.map((it) =>
              it.id === itemId
                ? {
                    ...it,
                    status: 'done',
                    efficiencyPct: best.metrics.overallEfficiencyPct,
                    fabricM: best.metrics.totalFabricUsedM,
                    valid: best.verification.valid,
                  }
                : it
            )
          );
        }
      } catch (err) {
        if (batchAbort.signal.aborted) {
          setBatchQueue((prev) =>
            prev.map((it) =>
              it.status === 'running' || it.status === 'queued'
                ? { ...it, status: 'error', reason: L('Đã dừng theo yêu cầu', 'Cancelled by user') }
                : it
            )
          );
          break;
        }
        const isRefusal = err instanceof SolverRefusalError;
        const reason = isRefusal
          ? `${err.status}: ${err.reasons.map((r) => (typeof r === 'string' ? r : say(lang, r))).join('; ')}`
          : err instanceof Error
            ? err.message
            : 'Invalid JSON';
        if (isRefusal) {
          setRefusalError({ status: err.status, reasons: err.reasons });
        }
        setBatchQueue((prev) =>
          prev.map((it) =>
            it.id === itemId ? { ...it, status: isRefusal ? 'refused' : 'error', reason } : it
          )
        );
      } finally {
        setSolving(false);
      }
    }
    if (solveJob.current === batchAbort) {
      solveJob.current = null;
    }
  };

  const handleSelectBatchResult = (id: string) => {
    const entry = batchResultsRef.current.get(id);
    if (!entry) return;
    setDataset(entry.dataset);
    setDatasetName(entry.fileName);
    setOptions(entry.options);
    setSolvedConstraints(entry.constraints);
    if (entry.options[0]) {
      setSelectedOptionId(entry.options[0].id);
      setSelectedMarkerId(entry.options[0].markers[0]?.marker_id ?? 1);
    }
    scrollToCadViewer();
  };

  const handleDownloadBatchResult = async (id: string) => {
    const entry = batchResultsRef.current.get(id);
    const best = entry?.options[0];
    if (!entry || !best) return;
    const blob = new Blob([JSON.stringify(best.outputJson, null, 2)], { type: 'application/json' });
    const cleanName = entry.fileName.replace(/\.json$/i, '');
    await saveBlobWithConfirmation(blob, `output_${cleanName}.json`, 'JSON File', 'application/json', '.json');
  };

  const applyMarker = (next: MarkerSummary) => {
    if (!dataset) return;
    if (ratioMarkerPreview?.marker_id === next.marker_id) {
      setRatioMarkerPreview(next);
      return;
    }
    if (!selectedOption) return;
    const optionId = selectedOption.id;
    setOptions((prev) =>
      prev.map((opt) => {
        if (opt.id !== optionId) return opt;
        const markers = opt.markers.map((mk) => (mk.marker_id === next.marker_id ? next : mk));
        const outputJson = markersToOutputJson(markers);
        return {
          ...opt,
          markers,
          outputJson,
          verification: verifyOutput(dataset, outputJson, solvedConstraints),
          metrics: computeEightMetrics(dataset, markers, opt.metrics.processingTimeMin * 60000),
        };
      })
    );
  };

  const handleUpdatePlacements = (markerId: number, nextPlacements: UIPlacement[]) => {
    const mk = cadMarkers.find((m) => m.marker_id === markerId);
    if (!dataset || !mk) return;
    applyMarker(buildMarkerSummary(markerId, mk.sizeRatio, mk.spreads, nextPlacements, dataset.W));
  };

  const repackMarker = async (markerId: number, lockedPlacements: UIPlacement[]) => {
    const mk = cadMarkers.find((m) => m.marker_id === markerId);
    if (!dataset || !mk) return;
    cancelPack();
    const job = new AbortController();
    packJob.current = job;
    setPacking(true);
    setSolveError(false);
    pushTessyStatus(
      'loading',
      { vi: `Đang xếp lại sơ đồ #${markerId}…`, en: `Re-nesting marker #${markerId}…` },
      lockedPlacements.length > 0
        ? { vi: `Giữ cố định ${lockedPlacements.length} chi tiết đã khóa và tối ưu phần còn lại.`, en: `Keeping ${lockedPlacements.length} locked piece(s) and re-nesting the rest.` }
        : { vi: 'Khôi phục và sắp xếp lại toàn bộ sơ đồ.', en: 'Resetting and re-packing the entire marker.' }
    );
    try {
      let next: MarkerSummary | null = null;
      if (useRemoteApi && backend.connected) {
        if (lockedPlacements.length > 0) {
          next = await renestLockedRemote(dataset, mk, lockedPlacements, cadConstraints);
        } else {
          const res = await nestSingleMarkerRemote(
            dataset,
            mk.sizeRatio,
            cadConstraints,
            mk.marker_id,
            mk.spreads,
            20.0,
            job.signal
          );
          next = res.marker;
        }
      }
      if (!next) {
        next = await packMarkerInWorker(
          dataset,
          cadConstraints,
          mk,
          lockedPlacements,
          job.signal
        );
      }
      if (!job.signal.aborted && next) {
        soundEngine.playComplete();
        applyMarker(next);
        pushTessyStatus(
          'success',
          { vi: `Xếp lại sơ đồ #${markerId} xong!`, en: `Marker #${markerId} re-nested!` },
          {
            vi: `Hiệu suất: ${num('vi', next.efficiencyPct, 2)}% · Chiều dài: ${num('vi', next.lengthM, 3)} m.`,
            en: `Efficiency: ${num('en', next.efficiencyPct, 2)}% · Length: ${num('en', next.lengthM, 3)} m.`,
          }
        );
      }
    } catch (err) {
      if (!job.signal.aborted) {
        if (err instanceof SolverRefusalError) {
          setRefusalError({ status: err.status, reasons: err.reasons });
          pushTessyStatus(
            'error',
            { vi: `Không thể xếp lại (${err.status})`, en: `Cannot re-nest (${err.status})` },
            {
              vi: err.reasons.map((r) => (typeof r === 'string' ? r : say('vi', r))).join(' · '),
              en: err.reasons.map((r) => (typeof r === 'string' ? r : say('en', r))).join(' · '),
            }
          );
        } else {
          console.error(err);
          setSolveError(true);
          pushTessyStatus(
            'error',
            { vi: `Lỗi xếp lại sơ đồ #${markerId}`, en: `Failed to re-nest marker #${markerId}` },
            { vi: 'Vui lòng kiểm tra các chi tiết đang khóa và thử lại.', en: 'Please inspect the locked pieces and try again.' }
          );
        }
      }
    } finally {
      if (packJob.current === job) {
        packJob.current = null;
        setPacking(false);
      }
    }
  };

  const saveBlobWithConfirmation = async (
    blob: Blob,
    suggestedName: string,
    description: string,
    mime: string,
    ext: string
  ): Promise<'saved' | 'cancelled' | 'fallback'> => {
    const picker = (window as unknown as {
      showSaveFilePicker?: (opts: {
        suggestedName: string;
        types: { description: string; accept: Record<string, string[]> }[];
      }) => Promise<{
        createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
      }>;
    }).showSaveFilePicker;

    if (typeof picker === 'function') {
      try {
        const handle = await picker({
          suggestedName,
          types: [{ description, accept: { [mime]: [ext] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return 'saved';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
        // If blocked by browser context, fall through to anchor download
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggestedName;
    a.click();
    URL.revokeObjectURL(url);
    return 'fallback';
  };

  const handleDownloadJson = async () => {
    if (!selectedOption) return;
    const blob = new Blob([JSON.stringify(selectedOption.outputJson, null, 2)], {
      type: 'application/json',
    });
    const cleanName = (datasetName || 'result').replace(/\.json$/i, '');
    const fileName = `output_${cleanName}.json`;
    const outcome = await saveBlobWithConfirmation(
      blob,
      fileName,
      'JSON File',
      'application/json',
      '.json'
    );
    if (outcome === 'saved') {
      pushTessyStatus(
        'success',
        { vi: 'Đã lưu tệp kết quả JSON', en: 'Result JSON saved' },
        { vi: `Đã lưu tệp ${fileName} thành công.`, en: `Saved ${fileName} successfully.` }
      );
    } else if (outcome === 'fallback') {
      pushTessyStatus(
        'info',
        { vi: 'Đang mở hộp thoại lưu tệp', en: 'Opening save dialog' },
        { vi: `Chọn vị trí lưu cho ${fileName} trong trình duyệt.`, en: `Choose a destination for ${fileName} in your browser.` }
      );
    }
  };

  const handleDownloadSvg = async (svgEl: SVGSVGElement | null, markerId: number) => {
    if (!svgEl) return;
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const fileName = `marker_${markerId}.svg`;
    const outcome = await saveBlobWithConfirmation(
      blob,
      fileName,
      'SVG Vector Drawing',
      'image/svg+xml',
      '.svg'
    );
    if (outcome === 'saved') {
      pushTessyStatus(
        'success',
        { vi: `Đã lưu bản vẽ sơ đồ #${markerId}`, en: `Marker #${markerId} SVG saved` },
        { vi: `Đã lưu tệp ${fileName} thành công.`, en: `Saved ${fileName} successfully.` }
      );
    } else if (outcome === 'fallback') {
      pushTessyStatus(
        'info',
        { vi: `Đang mở hộp thoại lưu sơ đồ #${markerId}`, en: `Opening save dialog for marker #${markerId}` },
        { vi: `Chọn vị trí lưu cho ${fileName} trong trình duyệt.`, en: `Choose a destination for ${fileName} in your browser.` }
      );
    }
  };

  const handleOpenScenarioInStudio = (sampleId: string, mode: DirectionMode) => {
    const sample = OFFICIAL_SAMPLES.find((s) => s.id === sampleId) ?? OFFICIAL_SAMPLES[0];
    setConstraints((prev) => ({ ...prev, directionMode: mode }));
    handleSelectNavSection('plan');
    loadSample(sample, true, true);
  };

  const cadMarkers = ratioMarkerPreview
    ? [ratioMarkerPreview, ...(selectedOption?.markers ?? [])]
    : selectedOption?.markers ?? [];

  const activeCadMarker = cadMarkers.find((m) => m.marker_id === selectedMarkerId) ?? cadMarkers[0];
  const isPreview = !!ratioMarkerPreview && activeCadMarker === ratioMarkerPreview;
  const cadConstraints = isPreview ? constraints : solvedConstraints;

  const previewVerification = useMemo(
    () =>
      dataset && ratioMarkerPreview
        ? verifyOutput(
            { ...dataset, order: ratioMarkerPreview.sizeRatio },
            markersToOutputJson([ratioMarkerPreview]),
            constraints
          )
        : null,
    [dataset, ratioMarkerPreview, constraints]
  );
  const currentVerification = (activeTab === 'plan' || activeTab === 'cad') && isPreview
    ? previewVerification
    : selectedOption?.verification ?? null;
  const verificationHelpCode = currentVerification?.missingSetDetails.length
    ? 'MISSING_PIECE'
    : currentVerification?.overlapPairs
      ? 'OVERLAP'
      : currentVerification?.outOfBoundsCount
        ? 'OUT_OF_FABRIC'
        : undefined;

  return (
    <div className="app-shell">
      <FabricPhysicsBg />
      <Header
        activeSection={activeNavSection}
        onSelectSection={handleSelectNavSection}
        lang={lang}
        onSelectLang={changeLang}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {activeTab === 'demo' ? (
        <>
          <DemoPage
            lang={lang}
            onTryMode={tryDirectionMode}
            cases={
              <InteractiveDemoShowcase
                lang={lang}
                dataset={dataset}
                marker={selectedOption?.markers[0] ?? null}
                soundEnabled={soundEnabled}
                onToggleSound={handleToggleSound}
                onOpenScenarioInStudio={handleOpenScenarioInStudio}
                onExitDemo={() => {
                  window.location.hash = 'demo';
                }}
              />
            }
          />
          <SiteFooter lang={lang} onScrollTop={() => handleSelectNavSection('home')} />
        </>
      ) : (
        <>
          <LandingPage
            lang={lang}
            theme={theme}
            onJumpToSection={(sec) => handleSelectNavSection(sec)}
          />

          <main className="main-content single-page-studio">
            {/* ===== SECTION 03: TÍNH VẢI & SƠ ĐỒ CẮT ===== */}
            <section id="sec-plan" className="studio-flow-section">
              <div className="flow-section-head">
                <span className="flow-eyebrow">{L('03 · TÍNH VẢI & SƠ ĐỒ CẮT', '03 · CUTTING PLAN & MARKERS')}</span>
                <h2>{L('Chọn đơn hàng, xếp sơ đồ và kéo chỉnh từng mảnh', 'Pick an order, pack markers, and adjust pieces')}</h2>
              </div>

              {selectedOption && (
                <div className="studio-topbar">
                  <div>
                    <div style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--red)' }}>
                      {datasetName}
                    </div>
                    <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 'var(--fs-title)', color: 'var(--navy)' }}>
                      {say(lang, selectedOption.name)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    <span className="badge badge-pass">
                      {L('Hiệu suất', 'Efficiency')}: {num(lang, selectedOption.metrics.overallEfficiencyPct, 2)}%
                    </span>
                    <span className="badge badge-navy">
                      {L('Tổng vải', 'Total fabric')}: {num(lang, selectedOption.metrics.totalFabricUsedM, 2)} m
                    </span>
                    <span className="badge badge-navy">
                      {selectedOption.metrics.markerCount} {L('sơ đồ', 'markers')} / {selectedOption.metrics.spreadCount} {L('bàn', 'spreads')}
                    </span>
                  </div>
                </div>
              )}

              {solveError && (
                <div className="card" role="alert" style={{ color: 'var(--fail)' }}>
                  {L('Không tính được. Vui lòng kiểm tra dữ liệu và giới hạn rồi thử lại.', 'The calculation failed. Please check the data and limits, then try again.')}
                  <button type="button" className="btn btn-sm" onClick={() => requestHelp(undefined, L('Cách xử lý khi không tính được kế hoạch cắt?', 'What to do when the cutting plan cannot be calculated?'))}>
                    {lang === 'vi' ? 'Hỏi Tessy cách xử lý' : 'Ask Tessy for help'}
                  </button>
                </div>
              )}

              {dataset && (showLiveSim || solving) && (
                <LiveNestingSimulator
                  key={simRunKey}
                  lang={lang}
                  dataset={dataset}
                  datasetName={datasetName}
                  marker={selectedOption?.markers[0] ?? null}
                  constraints={constraints}
                  solving={solving}
                  soundEnabled={soundEnabled}
                  onToggleSound={handleToggleSound}
                  onOpenCad={
                    selectedOption?.markers[0]
                      ? () => {
                          setSelectedMarkerId(selectedOption.markers[0].marker_id);
                          scrollToCadViewer();
                        }
                      : undefined
                  }
                  onClose={() => setShowLiveSim(false)}
                />
              )}

              <OrderInputPanel
                lang={lang}
                dataset={dataset}
                datasetName={datasetName}
                constraints={constraints}
                solving={solving}
                deepProgress={deepProgress}
                backendConnected={useRemoteApi && backend.connected}
                uploadError={uploadError && say(lang, uploadError)}
                refusalError={refusalError}
                securityAlert={securityAlert}
                solveSource={solveSource}
                batchQueue={batchQueue}
                qualifyingList={qualifyingList}
                qualifyingLoading={qualifyingLoading}
                onAskUploadError={() => requestHelp('BAD_FILE')}
                onDismissSecurityAlert={() => setSecurityAlert(null)}
                onTestMaliciousDemo={handleTestMaliciousDemo}
                onLoadFiles={handleUploadFiles}
                onSelectBatchResult={handleSelectBatchResult}
                onDownloadBatchResult={handleDownloadBatchResult}
                onClearBatch={() => {
                  batchResultsRef.current.clear();
                  setBatchQueue([]);
                }}
                onLoadSample={(s) => loadSample(s, true, true)}
                onLoadQualifyingSet={handleLoadQualifyingSet}
                onChangeConstraints={setConstraints}
                onRunSolve={() => dataset && runSolveFor(dataset, constraints, true, null, true, datasetName, false)}
                onRunDeepSolve={() => dataset && runSolveFor(dataset, constraints, true, null, true, datasetName, true)}
                onCancelSolve={cancelSolve}
                onReplaySimulation={() => {
                  soundEngine.unlock();
                  setShowLiveSim(true);
                  setSimRunKey((k) => k + 1);
                  scrollToDomSection('plan');
                }}
              />

              {dataset && (
                <div id="cad-viewer-section">
                  <CadViewer
                    lang={lang}
                    theme={theme}
                    dataset={dataset}
                    markers={cadMarkers}
                    activeMarkerId={selectedMarkerId}
                    constraints={cadConstraints}
                    verification={isPreview ? previewVerification : selectedOption?.verification ?? null}
                    busy={packing}
                    onSelectMarker={setSelectedMarkerId}
                    onUpdatePlacements={handleUpdatePlacements}
                    onRelayoutRemaining={repackMarker}
                    onResetMarker={(id) => repackMarker(id, [])}
                    onDownloadSvg={handleDownloadSvg}
                    onAskVerification={() => requestHelp(verificationHelpCode, L('Cách xử lý lỗi kiểm định sơ đồ cắt?', 'How to fix marker validation errors?'))}
                    onReplaySimulation={() => {
                      setShowLiveSim(true);
                      setSimRunKey((k) => k + 1);
                      scrollToDomSection('plan');
                    }}
                  />
                </div>
              )}

              <PlanComparison
                lang={lang}
                options={options}
                selectedOptionId={selectedOptionId}
                selectedMarkerId={selectedMarkerId}
                onSelectOption={(id) => {
                  setSelectedOptionId(id);
                  const opt = options.find((o) => o.id === id);
                  if (opt?.markers[0]) setSelectedMarkerId(opt.markers[0].marker_id);
                }}
                onOpenMarkerInCad={(mkId) => {
                  setRatioMarkerPreview(null);
                  setSelectedMarkerId(mkId);
                  scrollToCadViewer();
                }}
              />
            </section>

            {/* ===== SECTION 04: PHỐI CỠ S–XL ===== */}
            <section id="sec-ratio" className="studio-flow-section">
              <div className="flow-section-head">
                <span className="flow-eyebrow">{L('04 · PHỐI CỠ S · M · L · XL', '04 · SIZE MIX')}</span>
                <h2>{L('Thử gộp bốn cỡ S, M, L, XL trên một bàn cắt', 'Mix S, M, L, and XL on a single marker')}</h2>
              </div>
              <RatioNestingPanel
                lang={lang}
                dataset={dataset}
                constraints={constraints}
                useRemoteApi={useRemoteApi && backend.connected}
                onInspectRatioMarker={(mk) => {
                  setRatioMarkerPreview(mk);
                  setSelectedMarkerId(mk.marker_id);
                  scrollToCadViewer();
                }}
              />
            </section>

            {/* ===== SECTION 05: XUẤT PHIẾU CẮT ===== */}
            <section id="sec-export" className="studio-flow-section">
              <div className="flow-section-head">
                <span className="flow-eyebrow">{L('05 · XUẤT PHIẾU CẮT', '05 · EXPORT CUTTING SHEETS')}</span>
                <h2>{L('In phiếu trải vải và tải tệp cho máy cắt', 'Print spread sheets and download cutting files')}</h2>
              </div>
              <ExportAndChecklist
                lang={lang}
                dataset={dataset}
                datasetName={datasetName}
                selectedOption={selectedOption}
                onDownloadJson={handleDownloadJson}
              />
            </section>
          </main>

          {/* ===== SECTION 6: TẢI ỨNG DỤNG DESKTOP ===== */}
          <section id="sec-download" className="studio-download-band">
            <DownloadPage
              lang={lang}
              onNavigate={(tab) => navigateToTab(tab)}
            />
          </section>

          {/* ===== SECTION 7: RIÊNG TƯ & AN TOÀN (INNATE IMAGE 5) ===== */}
          <TrustShowcase lang={lang} />

          {/* ===== SECTION 8: MINIMAL FOOTER (INNATE IMAGE 4) ===== */}
          <SiteFooter lang={lang} onScrollTop={() => handleSelectNavSection('home')} />
        </>
      )}

      {dataset && selectedOption && (
        <PrintReport dataset={dataset} datasetName={datasetName} option={selectedOption} lang={lang} />
      )}

      <ChatSlot
        lang={lang}
        theme={theme}
        activeTab={activeTab === 'demo' ? 'demo' : (activeNavSection === 'ratio' || activeNavSection === 'export' ? activeNavSection : 'plan')}
        statusEvents={statusEvents}
        latestEvent={statusEvents[0] ?? null}
        onClearHistory={() => setStatusEvents([])}
      />
    </div>
  );
};

export default App;
