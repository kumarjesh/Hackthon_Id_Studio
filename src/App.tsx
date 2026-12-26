import React, { useEffect, useState } from "react";
import { BrandCustomizerModal } from "./components/BrandCustomizerModal";
import { IdCardStudio } from "./components/IdCardStudio";
import { SiteHeader } from "./components/SiteHeader";
import {
  DEFAULT_BRAND_CONFIG,
  HackathonBrandConfig,
  loadBrandConfig,
} from "./config/hackathonConfig";
import {
  CloudHealthResponse,
  checkCloudHealth,
  fetchCloudHackathon,
  readRouteContext,
  updateUrlOrgSlug,
} from "./utils/cloudApi";
import {
  StorageQuotaStatus,
  clearLocalBrandConfig,
  getStorageQuotaStatus,
  loadLocalBrandConfig,
  saveLocalBrandConfig,
} from "./utils/localPersistence";

export const App: React.FC = () => {
  const [routeCtx] = useState(() => readRouteContext());
  const [brand, setBrand] = useState<HackathonBrandConfig>(() =>
    loadBrandConfig(),
  );
  const [activeOrgSlug, setActiveOrgSlug] = useState<string | null>(
    routeCtx.orgSlug,
  );
  const [cloudPassStart, setCloudPassStart] = useState<number | null>(null);
  const [cloudHealth, setCloudHealth] = useState<CloudHealthResponse | null>(
    null,
  );
  const [cloudNotice, setCloudNotice] = useState<string>("");
  const [hasUnsavedCloudChanges, setHasUnsavedCloudChanges] = useState(false);
  const [quota, setQuota] = useState<StorageQuotaStatus>({
    backend: "indexeddb",
    severity: "ok",
    usageBytes: null,
    quotaBytes: null,
    percentUsed: null,
    configBytes: 0,
    persisted: null,
    message: "Checking browser storage...",
  });
  const [customizerOpen, setCustomizerOpen] = useState(false);

  useEffect(() => {
    document.title = `${brand.eventTitle}${brand.eventEdition ? `, ${brand.eventEdition}` : ""} — ID Card`;
  }, [brand.eventTitle, brand.eventEdition]);

  // Initial load: IndexedDB + Cloud health + optional ?org=<slug> fetch
  useEffect(() => {
    let active = true;
    (async () => {
      const [localResult, health] = await Promise.all([
        loadLocalBrandConfig(
          routeCtx.orgSlug ? `org_draft:${routeCtx.orgSlug}` : undefined,
        ),
        checkCloudHealth(),
      ]);
      if (!active) return;
      setCloudHealth(health);

      if (routeCtx.orgSlug && health.supabaseConfigured) {
        const remote = await fetchCloudHackathon(routeCtx.orgSlug);
        if (!active) return;
        if (remote.ok && remote.record) {
          setBrand(remote.record.config);
          setActiveOrgSlug(remote.record.slug);
          setCloudPassStart(remote.record.nextPassNumber);
          setHasUnsavedCloudChanges(false);
          const q = await getStorageQuotaStatus(remote.record.config);
          if (active) setQuota(q);
          return;
        }
        setCloudNotice(
          remote.error || `Hackathon "${routeCtx.orgSlug}" was not found.`,
        );
        setActiveOrgSlug(null);
      }

      setBrand(localResult.config);
      setQuota(localResult.quota);
    })();

    return () => {
      active = false;
    };
  }, [routeCtx.orgSlug]);

  const handleBrandChange = (next: HackathonBrandConfig) => {
    setBrand(next);
    if (activeOrgSlug) setHasUnsavedCloudChanges(true);
    const key = activeOrgSlug ? `org_draft:${activeOrgSlug}` : undefined;
    void saveLocalBrandConfig(next, key).then((res) => {
      setQuota(res.quota);
    });
  };

  const handleBrandReset = () => {
    setBrand(DEFAULT_BRAND_CONFIG);
    if (activeOrgSlug) setHasUnsavedCloudChanges(true);
    const key = activeOrgSlug ? `org_draft:${activeOrgSlug}` : undefined;
    void clearLocalBrandConfig(key).then((q) => setQuota(q));
  };

  const handleCloudConnected = (params: {
    slug: string;
    config: HackathonBrandConfig;
    nextPassNumber: number;
  }) => {
    setActiveOrgSlug(params.slug);
    setBrand(params.config);
    setCloudPassStart(params.nextPassNumber);
    setHasUnsavedCloudChanges(false);
    setCloudNotice("");
    updateUrlOrgSlug(params.slug);
    void saveLocalBrandConfig(params.config, `org_draft:${params.slug}`).then(
      (res) => setQuota(res.quota),
    );
  };

  const handleDisconnectCloud = () => {
    setActiveOrgSlug(null);
    setCloudPassStart(null);
    setHasUnsavedCloudChanges(false);
    updateUrlOrgSlug(null);
    void loadLocalBrandConfig().then((res) => {
      setBrand(res.config);
      setQuota(res.quota);
    });
  };

  return (
    <div className="id-card-shell">
      <SiteHeader
        brand={brand}
        attendeeMode={routeCtx.attendeeMode}
        activeOrgSlug={activeOrgSlug}
        quotaSeverity={quota.severity}
        onOpenBrandCustomizer={() => setCustomizerOpen(true)}
      />

      {cloudNotice && (
        <div className="cloud-toast-banner" role="status">
          <span>{cloudNotice}</span>
          <button
            type="button"
            className="cloud-toast-close"
            onClick={() => setCloudNotice("")}
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      )}

      <IdCardStudio
        brand={brand}
        attendeeMode={routeCtx.attendeeMode}
        activeOrgSlug={activeOrgSlug}
        cloudPassStart={cloudPassStart}
        onOpenBrandCustomizer={() => setCustomizerOpen(true)}
      />

      {!routeCtx.attendeeMode && (
        <BrandCustomizerModal
          open={customizerOpen}
          brand={brand}
          quota={quota}
          cloudHealth={cloudHealth}
          activeOrgSlug={activeOrgSlug}
          hasUnsavedCloudChanges={hasUnsavedCloudChanges}
          onChange={handleBrandChange}
          onReset={handleBrandReset}
          onCloudConnected={handleCloudConnected}
          onDisconnectCloud={handleDisconnectCloud}
          onClose={() => setCustomizerOpen(false)}
        />
      )}
    </div>
  );
};

export default App;
