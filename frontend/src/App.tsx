import React, { useEffect, useState } from 'react';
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
import {
  checkBackendHealth,
  relayoutMarker,
  solveCuttingPlan,
  type BackendHealth,
} from './services/apiClient';
import {
  buildMarkerSummary,
  computeEightMetrics,
  markersToOutputJson,
  packMarker,
} from './engine/cuttingPlan';
import { verifyOutput } from './engine/geometry';

const DEFAULT_CONSTRAINTS: PlanConstraints = {
  maxLayers: null,
  maxSetsPerMarker: null,
  maxMarkerLengthMm: null,
  directionMode: 'one_way_per_set',
  pieceRotOverrides: {},
};

const DEFAULT_TEAM: TeamMember[] = [
  { name: 'Kỹ sư hệ thống 1', studentId: 'ENG-01', role: 'Frontend & CAD' },
  { name: 'Kỹ sư hệ thống 2', studentId: 'ENG-02', role: 'AI Assistant' },
  { name: 'Kỹ sư hệ thống 3', studentId: 'ENG-03', role: 'Solver Engine' },
  { name: 'Kỹ sư hệ thống 4', studentId: 'ENG-04', role: 'Security & API' },
];

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>('vi');
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [dataset, setDataset] = useState<InputDataset | null>(null);
  const [datasetName, setDatasetName] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [constraints, setConstraints] = useState<PlanConstraints>(DEFAULT_CONSTRAINTS);
  const [solving, setSolving] = useState(false);
  const [options, setOptions] = useState<CuttingPlanOption[]>([]);
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [selectedMarkerId, setSelectedMarkerId] = useState<number>(1);
  const [ratioMarkerPreview, setRatioMarkerPreview] = useState<MarkerSummary | null>(null);
  const [team, setTeam] = useState<TeamMember[]>(DEFAULT_TEAM);
  const [useRemoteApi, setUseRemoteApi] = useState(false);
  const [backend, setBackend] = useState<BackendHealth>({
    connected: false,
    engineLabel: 'Client Exact Engine',
    baseUrl: '',
  });

  const selectedOption = options.find((o) => o.id === selectedOptionId) ?? options[0] ?? null;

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
    if (!raw || typeof raw !== 'object') throw new Error('File JSON không hợp lệ.');
    const obj = raw as Record<string, unknown>;
    if (typeof obj.W !== 'number' || obj.W <= 0) throw new Error('Thiếu trường khổ vải W > 0.');
    if (!obj.order || typeof obj.order !== 'object') throw new Error('Thiếu trường order.');
    if (!Array.isArray(obj.pieces) || obj.pieces.length === 0) {
      throw new Error('Thiếu danh sách chi tiết pieces.');
    }
    return raw as InputDataset;
  };

  const runSolveFor = async (ds: InputDataset, cons: PlanConstraints) => {
    setSolving(true);
    setRatioMarkerPreview(null);
    try {
      const { options: nextOptions } = await solveCuttingPlan(ds, cons, useRemoteApi);
      setOptions(nextOptions);
      if (nextOptions.length > 0) {
        setSelectedOptionId(nextOptions[0].id);
        setSelectedMarkerId(nextOptions[0].markers[0]?.marker_id ?? 1);
      }
    } finally {
      setSolving(false);
    }
  };

  const loadSample = async (sample: SampleItem, autoSolve = true) => {
    setUploadError(null);
    try {
      const res = await fetch(sample.file);
      if (!res.ok) throw new Error(`Không tải được ${sample.label}`);
      const json = parseAndValidateJson(await res.json());
      setDataset(json);
      setDatasetName(sample.label);
      if (autoSolve) {
        await runSolveFor(json, constraints);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Lỗi đọc bộ dữ liệu mẫu.');
    }
  };

  const handleUploadFile = async (file: File) => {
    setUploadError(null);
    try {
      const text = await file.text();
      const json = parseAndValidateJson(JSON.parse(text));
      setDataset(json);
      setDatasetName(file.name);
      await runSolveFor(json, constraints);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'File JSON không đúng định dạng BTC.');
    }
  };

  const handleUpdatePlacements = (markerId: number, nextPlacements: UIPlacement[]) => {
    if (!dataset || !selectedOption) return;
    const t0 = performance.now();
    const updatedMarkers = selectedOption.markers.map((mk) =>
      mk.marker_id === markerId
        ? buildMarkerSummary(mk.marker_id, mk.sizeRatio, mk.spreads, nextPlacements, dataset.W)
        : mk
    );
    const outputJson = markersToOutputJson(updatedMarkers);
    const verification = verifyOutput(dataset, outputJson, constraints);
    const metrics = computeEightMetrics(dataset, updatedMarkers, Math.max(5, performance.now() - t0));

    setOptions((prev) =>
      prev.map((opt) =>
        opt.id === selectedOption.id
          ? { ...opt, markers: updatedMarkers, outputJson, verification, metrics }
          : opt
      )
    );
  };

  const handleRelayoutRemaining = async (markerId: number, lockedPlacements: UIPlacement[]) => {
    if (!dataset || !selectedOption) return;
    const updated = await relayoutMarker(
      dataset,
      selectedOption,
      markerId,
      lockedPlacements,
      constraints
    );
    setOptions((prev) => prev.map((opt) => (opt.id === selectedOption.id ? updated : opt)));
  };

  const handleResetMarker = (markerId: number) => {
    if (!dataset || !selectedOption) return;
    const target = selectedOption.markers.find((m) => m.marker_id === markerId);
    if (!target) return;
    const repacked = packMarker(dataset, markerId, target.sizeRatio, target.spreads, constraints, []);
    handleUpdatePlacements(markerId, repacked.placements);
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
        onSelectLang={setLang}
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
          {selectedOption && (
            <div className="studio-topbar">
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--red)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  TESSERAX · {datasetName}
                </div>
                <div style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: 18, color: 'var(--navy)' }}>
                  {selectedOption.name}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <span className="badge badge-pass">
                  Hiệu suất: {selectedOption.metrics.overallEfficiencyPct.toFixed(2)}%
                </span>
                <span className="badge badge-navy">
                  Tổng vải: {selectedOption.metrics.totalFabricUsedM.toFixed(2)} m
                </span>
                <span className="badge badge-navy">
                  {selectedOption.metrics.markerCount} sơ đồ / {selectedOption.metrics.spreadCount} bàn
                </span>
              </div>
            </div>
          )}

          {activeTab === 'plan' && (
            <>
              <OrderInputPanel
                lang={lang}
                dataset={dataset}
                datasetName={datasetName}
                constraints={constraints}
                solving={solving}
                uploadError={uploadError}
                onLoadFile={handleUploadFile}
                onLoadSample={(s) => loadSample(s, true)}
                onChangeConstraints={setConstraints}
                onRunSolve={() => dataset && runSolveFor(dataset, constraints)}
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
              constraints={constraints}
              verification={selectedOption?.verification ?? null}
              onSelectMarker={setSelectedMarkerId}
              onUpdatePlacements={handleUpdatePlacements}
              onRelayoutRemaining={handleRelayoutRemaining}
              onResetMarker={handleResetMarker}
              onDownloadSvg={handleDownloadSvg}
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

      <ChatSlot
        lang={lang}
        activeTab={activeTab}
        directionMode={constraints.directionMode}
        verification={selectedOption?.verification ?? null}
        onNavigate={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
};

export default App;
