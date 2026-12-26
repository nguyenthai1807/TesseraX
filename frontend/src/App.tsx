import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveTab,
  CuttingPlanOption,
  DirectionMode,
  InputDataset,
  Lang,
  MarkerSummary,
  OutputJson,
  PlanConstraints,
  TeamMember,
  ThemeMode,
  UIPlacement,
} from './types/cutting';
import { Header, type NavSectionId } from './components/Header';
import { FabricPhysicsBg } from './components/FabricPhysicsBg';
import { LandingPage } from './components/LandingPage';
import { TrustShowcase } from './components/TrustShowcase';
import { DemoPage } from './demo/DemoPage';
import { DownloadPage } from './components/DownloadPage';
import { OFFICIAL_SAMPLES, OrderInputPanel, type SampleItem } from './components/OrderInputPanel';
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
  renestLockedRemote,
  solveCuttingPlan,
  type BackendHealth,
  type QualifyingRecord,
} from './services/apiClient';
import { packMarkerInWorker } from './services/engineWorker';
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

const defaultTeam = (lang: Lang): TeamMember[] => {
  const L = pick(lang);
  return [
    { name: L('Kỹ sư hệ thống 1', 'System engineer 1'), studentId: 'ENG-01', role: L('Giao diện & CAD', 'Frontend & CAD') },
    { name: L('Kỹ sư hệ thống 2', 'System engineer 2'), studentId: 'ENG-02', role: L('Trợ lý AI', 'AI Assistant') },
    { name: L('Kỹ sư hệ thống 3', 'System engineer 3'), studentId: 'ENG-03', role: L('Bộ giải v6.0', 'Solver Engine v6.0') },
    { name: L('Kỹ sư hệ thống 4', 'System engineer 4'), studentId: 'ENG-04', role: L('Bảo mật & API', 'Security & API') },
  ];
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
  const [visitedCad, setVisitedCad] = useState(false);
  const [downloadedResult, setDownloadedResult] = useState(false);
  const [dataset, setDataset] = useState<InputDataset | null>(null);
  const [datasetName, setDatasetName] = useState<string>('');
  const [uploadError, setUploadError] = useState<LocalText | null>(null);
  const [statusEvents, setStatusEvents] = useState<TessyStatusEvent[]>([]);
  const statusSeq = useRef(0);
  const [constraints, setConstraints] = useState<PlanConstraints>(DEFAULT_CONSTRAINTS);
  const [solvedConstraints, setSolvedConstraints] = useState<PlanConstraints>(DEFAULT_CONSTRAINTS);
  const [solving, setSolving] = useState(false);
  const [solveError, setSolveError] = useState(false);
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
  const [team, setTeam] = useState<TeamMember[]>(() => defaultTeam(lang));
  const [useRemoteApi, setUseRemoteApi] = useState(false);
  const [backend, setBackend] = useState<BackendHealth>({
    connected: false,
    engineLabel: 'Client Exact Engine',
    baseUrl: '',
  });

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

  const SECTION_DOM_IDS: Record<Exclude<NavSectionId, 'demo'>, string> = {
    home: 'sec-home',
    how: 'sec-how',
    plan: 'sec-plan',
    ratio: 'sec-ratio',
    export: 'sec-export',
    download: 'sec-download',
  };

  const scrollToDomSection = (section: Exclude<NavSectionId, 'demo'>) => {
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
    const order: Exclude<NavSectionId, 'demo'>[] = ['home', 'how', 'plan', 'ratio', 'export', 'download'];
    const onScrollSpy = () => {
      const probeY = window.scrollY + 180;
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
    if ((activeTab === 'plan' || activeTab === 'cad') && selectedOption) setVisitedCad(true);
  }, [activeTab, selectedOption]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = pick(lang)('TesseraX — Nền tảng Giác sơ đồ & Lập kế hoạch cắt thông minh', 'TesseraX — Smart Marker Nesting & Cutting Plan Platform');
    document.querySelector('meta[name="description"]')?.setAttribute(
      'content',
      pick(lang)(
        'Giải pháp giác sơ đồ 2D & lập kế hoạch cắt đa cỡ (S, M, L, XL) chuẩn 0,01 mm dành cho doanh nghiệp dệt may hiện đại.',
        '2D marker nesting and multi-size (S, M, L, XL) cutting plans to 0.01 mm for modern garment manufacturers.'
      )
    );
  }, [lang]);
  const changeLang = (next: Lang) => {
    const from = defaultTeam(lang);
    const to = defaultTeam(next);
    setTeam((prev) =>
      prev.map((m, i) => ({
        ...m,
        name: m.name === from[i]?.name ? to[i].name : m.name,
        role: m.role === from[i]?.role ? to[i].role : m.role,
      }))
    );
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
    // Preload default official sample silently (no auto sound/sim until user interacts)
    loadSample(OFFICIAL_SAMPLES[3], true, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    precomputedV6?: { output: OutputJson; label: string } | null,
    notifyStatus = true,
    labelName?: string
  ) => {
    solveJob.current?.abort();
    cancelPack();
    const job = new AbortController();
    solveJob.current = job;
    setSolving(true);
    setSolveError(false);
    setRatioMarkerPreview(null);
    const activeLabel = labelName || datasetName || 'dataset';
    if (notifyStatus) {
      pushTessyStatus(
        'loading',
        { vi: 'Đang xếp rập & tính sơ đồ…', en: 'Nesting markers & planning…' },
        { vi: `Đang tối ưu sơ đồ cắt cho ${activeLabel} (khổ ${ds.W} mm).`, en: `Optimising cutting plan for ${activeLabel} (W = ${ds.W} mm).` }
      );
    }
    if (launchSim) {
      soundEngine.unlock();
      setShowLiveSim(true);
      setSimRunKey((k) => k + 1);
    }
    try {
      const { options: nextOptions } = await solveCuttingPlan(
        ds,
        cons,
        useRemoteApi && backend.connected,
        job.signal,
        undefined,
        precomputedV6
      );
      if (job.signal.aborted) return;
      cancelPack();
      setRatioMarkerPreview(null);
      setSolvedConstraints(cons);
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
    } finally {
      if (solveJob.current === job) {
        solveJob.current = null;
        setSolving(false);
      }
    }
  };

  const openDataset = async (
    raw: unknown,
    name: string,
    autoSolve: boolean,
    launchSim = true,
    precomputedV6?: { output: OutputJson; label: string } | null,
    notifyStatus = true
  ) => {
    const parsed = parseAndValidateJson(raw);
    cancelSolve();
    cancelPack();
    setOptions([]);
    setVisitedCad(false);
    setDownloadedResult(false);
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
      precomputedV6 ??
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
      const pre = bundle.v6Output
        ? { output: bundle.v6Output, label: bundle.v6BestName || 'BE v6.0 Optimal' }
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
      setVisitedCad(false);
      setDownloadedResult(false);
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

  const handleUploadFile = async (file: File) => {
    setUploadError(null);
    const request = ++loadRequest.current;
    try {
      const text = await file.text();
      if (request !== loadRequest.current) return;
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
      if (useRemoteApi && backend.connected && lockedPlacements.length > 0) {
        next = await renestLockedRemote(dataset, mk, lockedPlacements, cadConstraints);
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
        console.error(err);
        setSolveError(true);
        pushTessyStatus(
          'error',
          { vi: `Lỗi xếp lại sơ đồ #${markerId}`, en: `Failed to re-nest marker #${markerId}` },
          { vi: 'Vui lòng kiểm tra các chi tiết đang khóa và thử lại.', en: 'Please inspect the locked pieces and try again.' }
        );
      }
    } finally {
      if (packJob.current === job) {
        packJob.current = null;
        setPacking(false);
      }
    }
  };

  const handleDownloadJson = () => {
    if (!selectedOption) return;
    const blob = new Blob([JSON.stringify(selectedOption.outputJson, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const cleanName = (datasetName || 'result').replace(/\.json$/i, '');
    a.href = url;
    a.download = `output_${cleanName}.json`;
    a.click();
    setDownloadedResult(true);
    URL.revokeObjectURL(url);
    pushTessyStatus(
      'success',
      { vi: 'Đã xuất tệp kết quả JSON', en: 'Result JSON exported' },
      { vi: `Đã tải về output_${cleanName}.json thành công.`, en: `Downloaded output_${cleanName}.json successfully.` }
    );
  };

  const handleDownloadSvg = (svgEl: SVGSVGElement | null, markerId: number) => {
    if (!svgEl) return;
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marker_${markerId}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    pushTessyStatus(
      'success',
      { vi: `Đã xuất bản vẽ sơ đồ #${markerId}`, en: `Marker #${markerId} SVG exported` },
      { vi: `Tệp marker_${markerId}.svg đã được tải về máy.`, en: `marker_${markerId}.svg has been downloaded.` }
    );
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
            {/* ===== SECTION 3: TÍNH VẢI & SƠ ĐỒ ===== */}
            <section id="sec-plan" className="studio-flow-section">
              <div className="flow-section-head">
                <span className="flow-eyebrow">{L('01 · TÍNH VẢI & SƠ ĐỒ CẮT', '01 · CUTTING PLAN & MARKERS')}</span>
                <h2>{L('Tải đơn hàng, chạy tối ưu & chỉnh tay sơ đồ', 'Load order, optimise & edit markers')}</h2>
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
                uploadError={uploadError && say(lang, uploadError)}
                qualifyingList={qualifyingList}
                qualifyingLoading={qualifyingLoading}
                onAskUploadError={() => requestHelp('BAD_FILE')}
                onLoadFile={handleUploadFile}
                onLoadSample={(s) => loadSample(s, true, true)}
                onLoadQualifyingSet={handleLoadQualifyingSet}
                onChangeConstraints={setConstraints}
                onRunSolve={() => dataset && runSolveFor(dataset, constraints, true)}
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

            {/* ===== SECTION 4: PHỐI CỠ S–XL ===== */}
            <section id="sec-ratio" className="studio-flow-section">
              <div className="flow-section-head">
                <span className="flow-eyebrow">{L('02 · PHỐI CỠ S · M · L · XL', '02 · SIZE MIX')}</span>
                <h2>{L('Thử tỷ lệ phối cỡ trực tiếp', 'Test custom size ratios')}</h2>
              </div>
              <RatioNestingPanel
                lang={lang}
                dataset={dataset}
                constraints={constraints}
                onInspectRatioMarker={(mk) => {
                  setRatioMarkerPreview(mk);
                  setSelectedMarkerId(mk.marker_id);
                  scrollToCadViewer();
                }}
              />
            </section>

            {/* ===== SECTION 5: PHIẾU CẮT & XUẤT ===== */}
            <section id="sec-export" className="studio-flow-section">
              <div className="flow-section-head">
                <span className="flow-eyebrow">{L('03 · PHIẾU CẮT & XUẤT DỮ LIỆU', '03 · CUTTING SHEETS & EXPORT')}</span>
                <h2>{L('Kiểm định & xuất hồ sơ xưởng cắt', 'Verify & export production files')}</h2>
              </div>
              <ExportAndChecklist
                lang={lang}
                dataset={dataset}
                datasetName={datasetName}
                selectedOption={selectedOption}
                team={team}
                onChangeTeam={setTeam}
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
      />
    </div>
  );
};

export default App;
