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
import { Header } from './components/Header';
import { FabricPhysicsBg } from './components/FabricPhysicsBg';
import { LandingPage } from './components/LandingPage';
import { DemoPage } from './demo/DemoPage';
import { DownloadPage } from './components/DownloadPage';
import { OFFICIAL_SAMPLES, OrderInputPanel, type SampleItem } from './components/OrderInputPanel';
import { PlanComparison } from './components/PlanComparison';
import { CadViewer } from './components/CadViewer';
import { RatioNestingPanel } from './components/RatioNestingPanel';
import { ExportAndChecklist } from './components/ExportAndChecklist';
import { ChatSlot } from './components/ChatSlot';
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
    if (window.location.hash.startsWith('#download')) return 'download';
    return 'home';
  });
  const [visitedCad, setVisitedCad] = useState(false);
  const [downloadedResult, setDownloadedResult] = useState(false);
  const [dataset, setDataset] = useState<InputDataset | null>(null);
  const [datasetName, setDatasetName] = useState<string>('');
  const [uploadError, setUploadError] = useState<LocalText | null>(null);
  const [helpRequest, setHelpRequest] = useState<{ id: number; code?: 'BAD_FILE' | 'MISSING_PIECE' | 'OVERLAP' | 'OUT_OF_FABRIC'; question?: string } | null>(null);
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

  const selectedOption = options.find((o) => o.id === selectedOptionId) ?? options[0] ?? null;
  useEffect(() => {
    if (activeTab === 'cad' && selectedOption) setVisitedCad(true);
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
    setActiveTab('plan');
    window.scrollTo({ top: 0 });
    if (dataset) runSolveFor(dataset, next);
  };
  const requestHelp = (code?: 'BAD_FILE' | 'MISSING_PIECE' | 'OVERLAP' | 'OUT_OF_FABRIC', question?: string) =>
    setHelpRequest((prev) => ({ id: (prev?.id ?? 0) + 1, code, question }));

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
    precomputedV6?: { output: OutputJson; label: string } | null
  ) => {
    solveJob.current?.abort();
    cancelPack();
    const job = new AbortController();
    solveJob.current = job;
    setSolving(true);
    setSolveError(false);
    setRatioMarkerPreview(null);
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
        setSelectedOptionId(nextOptions[0].id);
        setSelectedMarkerId(nextOptions[0].markers[0]?.marker_id ?? 1);
      }
    } catch (err) {
      if (!job.signal.aborted) {
        console.error(err);
        setSolveError(true);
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
    precomputedV6?: { output: OutputJson; label: string } | null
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

    const pre =
      precomputedV6 ??
      (parsed.verifiedOutput
        ? { output: parsed.verifiedOutput, label: 'Verified Qualifying Layout' }
        : null);

    if (autoSolve) await runSolveFor(parsed.dataset, cons, launchSim, pre);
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
      await openDataset(bundle.dataset, sample.label, autoSolve, launchSim, pre);
    } catch (err) {
      setUploadError(err instanceof LocalError ? err.text : { vi: 'Lỗi đọc bộ dữ liệu mẫu.', en: 'The sample dataset could not be read.' });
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
      await openDataset(raw, file.name, true, true);
    } catch (err) {
      setUploadError(err instanceof LocalError ? err.text : { vi: 'File JSON không đúng định dạng BTC.', en: 'The JSON file does not have the required format.' });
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
      }
    } catch (err) {
      if (!job.signal.aborted) {
        console.error(err);
        setSolveError(true);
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
  };

  const handleScrollToSection = (sectionId: string) => {
    setActiveTab('home');
    window.setTimeout(() => {
      const target = document.getElementById(sectionId);
      target?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const handleOpenScenarioInStudio = (sampleId: string, mode: DirectionMode) => {
    const sample = OFFICIAL_SAMPLES.find((s) => s.id === sampleId) ?? OFFICIAL_SAMPLES[0];
    setConstraints((prev) => ({ ...prev, directionMode: mode }));
    setActiveTab('plan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
  const currentVerification = activeTab === 'cad' && isPreview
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
        activeTab={activeTab}
        onTabChange={(tab) => {
          if (tab === 'demo') window.location.hash = 'demo';
          else if (tab === 'download') window.location.hash = 'download';
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onLoadSampleAndOpen={(sample) => {
          setActiveTab('plan');
          loadSample(sample, true, true);
        }}
        onScrollToSection={handleScrollToSection}
        onAskTessy={(question) => requestHelp(undefined, question)}
        lang={lang}
        onSelectLang={changeLang}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {activeTab === 'home' ? (
        <LandingPage
          lang={lang}
          theme={theme}
          backend={backend}
          useRemoteApi={useRemoteApi}
          onToggleRemoteApi={() => setUseRemoteApi((u) => !u)}
          bestEfficiencyPct={selectedOption?.metrics.overallEfficiencyPct ?? null}
          onStartStudio={(tab = 'plan') => {
            if (tab === 'demo') window.location.hash = 'demo';
            setActiveTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onAskTessy={(question) => requestHelp(undefined, question)}
        />
      ) : activeTab === 'demo' ? (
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
      ) : activeTab === 'download' ? (
        <DownloadPage
          lang={lang}
          onNavigate={(tab) => {
            if (tab === 'demo') window.location.hash = 'demo';
            setActiveTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      ) : (
        <main className="main-content">
          {selectedOption && activeTab !== 'cad' && (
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

          {activeTab === 'plan' && (
            <>
              <nav className="demo-journey card" aria-label={lang === 'vi' ? 'Tiến trình demo' : 'Demo progress'}>
                <div className="demo-journey-heading">
                  <strong>{lang === 'vi' ? 'Hành trình vận hành' : 'Workflow progress'}</strong>
                  <span>{lang === 'vi' ? 'Theo dõi trực tiếp từ dữ liệu rập đến bàn cắt CNC' : 'Live step-by-step from pattern JSON to CNC cutting'}</span>
                </div>
                <ol>
                  {[
                    { label: lang === 'vi' ? 'Chọn đề' : 'Choose data', done: !!dataset, active: !dataset || !!uploadError },
                    { label: lang === 'vi' ? 'Mô phỏng & Giải' : 'Simulate & Solve', done: !!selectedOption, active: !!dataset && (solving || !selectedOption) },
                    { label: lang === 'vi' ? 'Kiểm định' : 'Validate', done: !!selectedOption?.verification.valid, active: !!selectedOption && !selectedOption.verification.valid },
                    { label: lang === 'vi' ? 'Xem CAD' : 'View CAD', done: visitedCad, active: !!selectedOption?.verification.valid && !visitedCad },
                    { label: lang === 'vi' ? 'Tải kết quả' : 'Export', done: downloadedResult, active: visitedCad && !downloadedResult },
                  ].map((step, i) => (
                    <li key={i} className={step.done ? 'done' : step.active ? 'current' : ''}>
                      <button type="button" disabled={i > 2 && !selectedOption} onClick={() => setActiveTab(i === 3 ? 'cad' : i === 4 ? 'export' : 'plan')} aria-current={step.active ? 'step' : undefined}>
                        <span className="demo-journey-number">{step.done ? '✓' : i + 1}</span>
                        <span>{step.label}</span>
                      </button>
                    </li>
                  ))}
                </ol>
                {selectedOption && !selectedOption.verification.valid && (
                  <button type="button" className="btn btn-sm" onClick={() => requestHelp(verificationHelpCode, L('Cách xử lý lỗi kiểm định sơ đồ cắt?', 'How to fix marker validation errors?'))}>
                    {lang === 'vi' ? 'Hỏi Tessy về lỗi kiểm định' : 'Ask Tessy about validation'}
                  </button>
                )}
              </nav>

              {/* LIVE STEP-BY-STEP MACHINE SIMULATOR (Replaces boring loading spinner!) */}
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
                          setActiveTab('cad');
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
                  window.scrollTo({ top: 120, behavior: 'smooth' });
                }}
              />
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
                  setActiveTab('cad');
                }}
              />
            </>
          )}

          {activeTab === 'cad' && dataset && (
            <>
              {showLiveSim && (
                <LiveNestingSimulator
                  key={`cad_${simRunKey}`}
                  lang={lang}
                  dataset={dataset}
                  datasetName={datasetName}
                  marker={activeCadMarker ?? null}
                  constraints={cadConstraints}
                  solving={packing}
                  soundEnabled={soundEnabled}
                  onToggleSound={handleToggleSound}
                  onClose={() => setShowLiveSim(false)}
                />
              )}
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
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </>
          )}

          {activeTab === 'ratio' && (
            <RatioNestingPanel
              lang={lang}
              dataset={dataset}
              constraints={constraints}
              onInspectRatioMarker={(mk) => {
                setRatioMarkerPreview(mk);
                setSelectedMarkerId(mk.marker_id);
                setActiveTab('cad');
              }}
            />
          )}

          {activeTab === 'export' && (
            <ExportAndChecklist
              lang={lang}
              dataset={dataset}
              datasetName={datasetName}
              selectedOption={selectedOption}
              team={team}
              onChangeTeam={setTeam}
              onDownloadJson={handleDownloadJson}
            />
          )}
        </main>
      )}

      {activeTab !== 'home' && (
        <SiteFooter
          lang={lang}
          backend={backend}
          useRemoteApi={useRemoteApi}
          onToggleRemoteApi={() => setUseRemoteApi((u) => !u)}
          onNavigate={(tab) => {
            if (tab === 'demo') window.location.hash = 'demo';
            setActiveTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onAskTessy={(question) => requestHelp(undefined, question)}
        />
      )}

      {activeTab === 'export' && dataset && selectedOption && (
        <PrintReport dataset={dataset} datasetName={datasetName} option={selectedOption} lang={lang} />
      )}

      <ChatSlot
        lang={lang}
        theme={theme}
        activeTab={activeTab}
        directionMode={constraints.directionMode}
        verification={activeTab === 'cad' && isPreview ? previewVerification : selectedOption?.verification ?? null}
        hasResults={!!selectedOption}
        uploadError={uploadError}
        helpRequest={helpRequest}
        onNavigate={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
};

export default App;
