import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveTab,
  CuttingPlanOption,
  InputDataset,
  Lang,
  MarkerSummary,
  PlanConstraints,
  TeamMember,
  UIPlacement,
} from './types/cutting';
import { Header } from './components/Header';
import { FabricPhysicsBg } from './components/FabricPhysicsBg';
import { LandingPage } from './components/LandingPage';
import { OFFICIAL_SAMPLES, OrderInputPanel, type SampleItem } from './components/OrderInputPanel';
import { PlanComparison } from './components/PlanComparison';
import { CadViewer } from './components/CadViewer';
import { RatioNestingPanel } from './components/RatioNestingPanel';
import { ExportAndChecklist } from './components/ExportAndChecklist';
import { ChatSlot } from './components/ChatSlot';
import { PrintReport } from './components/PrintReport';
import {
  checkBackendHealth,
  solveCuttingPlan,
  type BackendHealth,
} from './services/apiClient';
import { packMarkerInWorker } from './services/engineWorker';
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
  directionMode: 'one_way_per_set',
  pieceRotOverrides: {},
};

const defaultTeam = (lang: Lang): TeamMember[] => {
  const L = pick(lang);
  return [
    { name: L('Kỹ sư hệ thống 1', 'System engineer 1'), studentId: 'ENG-01', role: L('Giao diện & CAD', 'Frontend & CAD') },
    { name: L('Kỹ sư hệ thống 2', 'System engineer 2'), studentId: 'ENG-02', role: L('Trợ lý AI', 'AI Assistant') },
    { name: L('Kỹ sư hệ thống 3', 'System engineer 3'), studentId: 'ENG-03', role: L('Bộ giải', 'Solver Engine') },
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

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>(savedLang);
  const L = pick(lang);
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [visitedCad, setVisitedCad] = useState(false);
  const [downloadedResult, setDownloadedResult] = useState(false);
  const [dataset, setDataset] = useState<InputDataset | null>(null);
  const [datasetName, setDatasetName] = useState<string>('');
  const [uploadError, setUploadError] = useState<LocalText | null>(null);
  const [helpRequest, setHelpRequest] = useState<{ id: number; code?: 'BAD_FILE' | 'MISSING_PIECE' | 'OVERLAP' | 'OUT_OF_FABRIC'; question?: string } | null>(null);
  const [constraints, setConstraints] = useState<PlanConstraints>(DEFAULT_CONSTRAINTS);
  // Limits the shown plan was solved with: manual edits are checked against these, not unsaved form values
  const [solvedConstraints, setSolvedConstraints] = useState<PlanConstraints>(DEFAULT_CONSTRAINTS);
  const [solving, setSolving] = useState(false);
  const [solveError, setSolveError] = useState(false);
  const [packing, setPacking] = useState(false);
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
    // Example names follow the language; anything the user typed stays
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
  const requestHelp = (code?: 'BAD_FILE' | 'MISSING_PIECE' | 'OVERLAP' | 'OUT_OF_FABRIC', question?: string) =>
    setHelpRequest((prev) => ({ id: (prev?.id ?? 0) + 1, code, question }));

  useEffect(() => {
    checkBackendHealth().then((h) => {
      setBackend(h);
      if (h.connected) setUseRemoteApi(true);
    });
    // Preload default official sample metadata so switching to Studio is instant
    loadSample(OFFICIAL_SAMPLES[3], true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parseAndValidateJson = (raw: unknown): InputDataset => {
    if (!raw || typeof raw !== 'object') throw new LocalError({ vi: 'File JSON không hợp lệ.', en: 'The JSON file is not valid.' });
    const obj = raw as Record<string, unknown>;
    if (typeof obj.W !== 'number' || obj.W <= 0) throw new LocalError({ vi: 'Thiếu trường khổ vải W > 0.', en: 'The fabric width W > 0 is missing.' });
    if (!obj.order || typeof obj.order !== 'object') throw new LocalError({ vi: 'Thiếu trường order.', en: 'The order field is missing.' });
    if (!Array.isArray(obj.pieces) || obj.pieces.length === 0) {
      throw new LocalError({ vi: 'Thiếu danh sách chi tiết pieces.', en: 'The pieces list is missing.' });
    }
    return raw as InputDataset;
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

  const runSolveFor = async (ds: InputDataset, cons: PlanConstraints) => {
    solveJob.current?.abort();
    cancelPack();
    const job = new AbortController();
    solveJob.current = job;
    setSolving(true);
    setSolveError(false);
    setRatioMarkerPreview(null);
    try {
      const { options: nextOptions } = await solveCuttingPlan(ds, cons, useRemoteApi, job.signal);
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

  // Plans belong to one order: drop the old ones as soon as another order is loaded
  const openDataset = async (raw: unknown, name: string, autoSolve: boolean) => {
    const json = parseAndValidateJson(raw);
    cancelSolve();
    cancelPack();
    setOptions([]);
    setVisitedCad(false);
    setDownloadedResult(false);
    setRatioMarkerPreview(null);
    // Per-piece rotations refer to the previous order's pieces
    const cons = { ...constraints, pieceRotOverrides: {} };
    setConstraints(cons);
    setDataset(json);
    setDatasetName(name);
    if (autoSolve) await runSolveFor(json, cons);
  };

  const loadSample = async (sample: SampleItem, autoSolve = true) => {
    setUploadError(null);
    const request = ++loadRequest.current;
    try {
      const res = await fetch(sample.file);
      if (!res.ok) throw new LocalError({ vi: `Không tải được ${sample.label}`, en: `Could not load ${sample.label}` });
      const raw = await res.json();
      if (request !== loadRequest.current) return;
      await openDataset(raw, sample.label, autoSolve);
    } catch (err) {
      setUploadError(err instanceof LocalError ? err.text : { vi: 'Lỗi đọc bộ dữ liệu mẫu.', en: 'The sample dataset could not be read.' });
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
      await openDataset(raw, file.name, true);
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
          // Editing by hand does not change how long the plan took to compute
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
      const next = await packMarkerInWorker(
        dataset,
        cadConstraints,
        mk,
        lockedPlacements,
        job.signal
      );
      if (!job.signal.aborted) applyMarker(next);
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

  const cadMarkers = ratioMarkerPreview
    ? [ratioMarkerPreview, ...(selectedOption?.markers ?? [])]
    : selectedOption?.markers ?? [];

  const activeCadMarker = cadMarkers.find((m) => m.marker_id === selectedMarkerId) ?? cadMarkers[0];
  const isPreview = !!ratioMarkerPreview && activeCadMarker === ratioMarkerPreview;
  const cadConstraints = isPreview ? constraints : solvedConstraints;

  // A trial marker is not part of the plan, so it is checked against its own size ratio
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
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onLoadSampleAndOpen={(sample) => {
          setActiveTab('plan');
          loadSample(sample, true);
        }}
        onScrollToSection={handleScrollToSection}
        lang={lang}
        onSelectLang={changeLang}
        backend={backend}
        useRemoteApi={useRemoteApi}
        onToggleRemoteApi={() => setUseRemoteApi((u) => !u)}
      />

      {activeTab === 'home' ? (
        <LandingPage
          lang={lang}
          bestEfficiencyPct={selectedOption?.metrics.overallEfficiencyPct ?? null}
          onStartStudio={(tab = 'plan') => {
            setActiveTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      ) : (
        <main className="main-content">
          {/* Frosted Glass Studio Summary Bar */}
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
                  <strong>{lang === 'vi' ? 'Hành trình demo' : 'Demo journey'}</strong>
                  <span>{lang === 'vi' ? 'Theo dõi từng bước từ dữ liệu đến kết quả' : 'Follow each step from data to output'}</span>
                </div>
                <ol>
                  {[
                    { label: lang === 'vi' ? 'Chọn đề' : 'Choose data', done: !!dataset, active: !dataset || !!uploadError },
                    { label: lang === 'vi' ? 'Chạy giải' : 'Solve', done: !!selectedOption, active: !!dataset && (solving || !selectedOption) },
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
              <OrderInputPanel
                lang={lang}
                dataset={dataset}
                datasetName={datasetName}
                constraints={constraints}
                solving={solving}
                uploadError={uploadError && say(lang, uploadError)}
                onAskUploadError={() => requestHelp('BAD_FILE')}
                onLoadFile={handleUploadFile}
                onLoadSample={(s) => loadSample(s, true)}
                onChangeConstraints={setConstraints}
                onRunSolve={() => dataset && runSolveFor(dataset, constraints)}
                onCancelSolve={cancelSolve}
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
            <CadViewer
              lang={lang}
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
            />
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

      {activeTab === 'export' && dataset && selectedOption && (
        <PrintReport dataset={dataset} datasetName={datasetName} option={selectedOption} lang={lang} />
      )}

      <ChatSlot
        lang={lang}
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
