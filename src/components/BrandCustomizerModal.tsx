import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Database,
  Download,
  ExternalLink,
  HardDrive,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  DEFAULT_BRAND_CONFIG,
  HackathonBrandConfig,
  PartnerEntry,
} from "../config/hackathonConfig";
import {
  CloudHealthResponse,
  buildShareUrls,
  createCloudHackathon,
  fetchCloudHackathon,
  normalizeSlug,
  updateCloudHackathon,
} from "../utils/cloudApi";
import {
  StorageQuotaStatus,
  readOptimizedImageDataUrl,
} from "../utils/localPersistence";

interface BrandCustomizerModalProps {
  open: boolean;
  brand: HackathonBrandConfig;
  quota: StorageQuotaStatus;
  cloudHealth: CloudHealthResponse | null;
  activeOrgSlug: string | null;
  hasUnsavedCloudChanges: boolean;
  onChange: (next: HackathonBrandConfig) => void;
  onReset: () => void;
  onCloudConnected: (params: {
    slug: string;
    config: HackathonBrandConfig;
    nextPassNumber: number;
  }) => void;
  onDisconnectCloud: () => void;
  onClose: () => void;
}

type ModalTab = "branding" | "event" | "cities" | "partners" | "cloud";

export const BrandCustomizerModal: React.FC<BrandCustomizerModalProps> = ({
  open,
  brand,
  quota,
  cloudHealth,
  activeOrgSlug,
  hasUnsavedCloudChanges,
  onChange,
  onReset,
  onCloudConnected,
  onDisconnectCloud,
  onClose,
}) => {
  const [tab, setTab] = useState<ModalTab>("branding");
  const [copiedTs, setCopiedTs] = useState(false);
  const [importError, setImportError] = useState("");
  const [imageError, setImageError] = useState("");

  // Cloud state
  const [slugInput, setSlugInput] = useState(activeOrgSlug || "");
  const [pinInput, setPinInput] = useState("");
  const [loadSlugInput, setLoadSlugInput] = useState("");
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState("");
  const [cloudSuccess, setCloudSuccess] = useState("");
  const [copiedLink, setCopiedLink] = useState<"attendee" | "organizer" | null>(
    null,
  );

  const companyLogoInput = useRef<HTMLInputElement | null>(null);
  const sponsorLogoInput = useRef<HTMLInputElement | null>(null);
  const eventLogoInput = useRef<HTMLInputElement | null>(null);
  const configJsonInput = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const setField = <K extends keyof HackathonBrandConfig>(
    key: K,
    value: HackathonBrandConfig[K],
  ) => {
    onChange({ ...brand, [key]: value });
  };

  const handleUploadImage = async (
    file: File,
    onDone: (dataUrl: string) => void,
  ) => {
    try {
      setImageError("");
      const dataUrl = await readOptimizedImageDataUrl(file, 1400);
      onDone(dataUrl);
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : "Failed to process uploaded image.",
      );
    }
  };

  const handleCopyConfigTs = async () => {
    const content = `import type { HackathonBrandConfig } from "./hackathonConfig";\n\nexport const CUSTOM_BRAND_CONFIG: HackathonBrandConfig = ${JSON.stringify(brand, null, 2)};\n`;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedTs(true);
      window.setTimeout(() => setCopiedTs(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(brand, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hackathon-brand-config.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(
          String(reader.result || "{}"),
        ) as Partial<HackathonBrandConfig>;
        onChange({ ...DEFAULT_BRAND_CONFIG, ...parsed });
        setImportError("");
      } catch {
        setImportError(
          "Invalid JSON file. Please export a valid config JSON first.",
        );
      }
    };
    reader.readAsText(file);
  };

  const addPartner = () => {
    const next: PartnerEntry = {
      id: `partner-${Date.now()}`,
      name: `Partner ${brand.partners.length + 1}`,
    };
    setField("partners", [...brand.partners, next]);
  };

  const updatePartner = (idx: number, patch: Partial<PartnerEntry>) => {
    const copy = brand.partners.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    setField("partners", copy);
  };

  const removePartner = (idx: number) => {
    setField(
      "partners",
      brand.partners.filter((_, i) => i !== idx),
    );
  };

  const handlePublishNew = async () => {
    const cleanSlug = normalizeSlug(slugInput || brand.eventTitle);
    setSlugInput(cleanSlug);
    setCloudError("");
    setCloudSuccess("");
    if (cleanSlug.length < 3) {
      setCloudError("Hackathon slug must be at least 3 characters.");
      return;
    }
    if (pinInput.trim().length < 4) {
      setCloudError("Please choose an Organizer Edit PIN (at least 4 characters).");
      return;
    }
    setCloudBusy(true);
    const res = await createCloudHackathon({
      slug: cleanSlug,
      adminPin: pinInput.trim(),
      config: brand,
    });
    setCloudBusy(false);
    if (!res.ok || !res.record) {
      setCloudError(res.error || "Failed to publish hackathon.");
      return;
    }
    onCloudConnected(res.record);
    setCloudSuccess(
      `Published! Share the Attendee Link below — it works on every browser & device.`,
    );
  };

  const handleSaveCloudUpdates = async () => {
    if (!activeOrgSlug) return;
    setCloudError("");
    setCloudSuccess("");
    if (pinInput.trim().length < 4) {
      setCloudError("Enter your Organizer Edit PIN to update this hackathon.");
      return;
    }
    setCloudBusy(true);
    const res = await updateCloudHackathon({
      slug: activeOrgSlug,
      adminPin: pinInput.trim(),
      config: brand,
    });
    setCloudBusy(false);
    if (!res.ok || !res.record) {
      setCloudError(res.error || "Failed to save cloud updates.");
      return;
    }
    onCloudConnected(res.record);
    setCloudSuccess("Saved updates to Supabase! All visitors now see the latest branding.");
  };

  const handleLoadSlug = async () => {
    const clean = normalizeSlug(loadSlugInput);
    setCloudError("");
    setCloudSuccess("");
    if (clean.length < 3) {
      setCloudError("Enter a valid hackathon slug (at least 3 characters).");
      return;
    }
    setCloudBusy(true);
    const res = await fetchCloudHackathon(clean);
    setCloudBusy(false);
    if (!res.ok || !res.record) {
      setCloudError(res.error || `Hackathon "${clean}" not found.`);
      return;
    }
    setSlugInput(res.record.slug);
    onCloudConnected(res.record);
    setCloudSuccess(`Loaded "${res.record.slug}" from Supabase.`);
  };

  const copyShareUrl = async (kind: "attendee" | "organizer", url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(kind);
      window.setTimeout(() => setCopiedLink(null), 1800);
    } catch {
      // ignore
    }
  };

  const shareLinks = activeOrgSlug ? buildShareUrls(activeOrgSlug) : null;
  const supabaseReady = cloudHealth?.supabaseConfigured === true;

  return (
    <div
      className="brand-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="brand-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="brand-modal-title"
      >
        <div className="brand-modal-header">
          <div>
            <h2 id="brand-modal-title" className="brand-modal-title">
              Customize Hackathon &amp; Branding
            </h2>
            <p className="brand-modal-subtitle">
              Saved locally in IndexedDB across reboots; use Cloud &amp; Share for a public multi-browser link.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close organizer setup"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className={`quota-banner quota-${quota.severity}`} role="status">
          <div className="quota-banner-left">
            {quota.severity === "ok" ? (
              <HardDrive size={15} />
            ) : (
              <AlertTriangle size={15} />
            )}
            <span>{quota.message}</span>
          </div>
          <div className="quota-banner-right">
            {quota.percentUsed !== null && (
              <div className="quota-meter" title={`${quota.percentUsed.toFixed(1)}% browser quota used`}>
                <div
                  className="quota-meter-fill"
                  style={{ width: `${Math.min(100, Math.max(2, quota.percentUsed))}%` }}
                />
              </div>
            )}
            <span className={`cloud-pill ${activeOrgSlug ? "connected" : ""}`}>
              {activeOrgSlug ? (
                <>
                  <Cloud size={12} />
                  <span>
                    {activeOrgSlug}
                    {hasUnsavedCloudChanges ? " (unsaved)" : ""}
                  </span>
                </>
              ) : (
                <>
                  <Database size={12} />
                  <span>Local IndexedDB</span>
                </>
              )}
            </span>
          </div>
        </div>

        <div className="brand-modal-tabs" role="tablist">
          {(
            [
              ["branding", "Company & Sponsor"],
              ["event", "Event & Badge"],
              ["cities", "Cities, Roles & Share"],
              ["partners", "Partners & Header"],
              ["cloud", "Cloud & Share"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`brand-tab ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
              {id === "cloud" && hasUnsavedCloudChanges ? " •" : ""}
            </button>
          ))}
        </div>

        <div className="brand-modal-body">
          {imageError && <p className="brand-error" style={{ marginBottom: 12 }}>{imageError}</p>}

          {tab === "branding" && (
            <div className="brand-grid">
              <div className="brand-group">
                <h3>Organizer / Company</h3>
                <div className="field">
                  <label htmlFor="cfg-company">Company Name</label>
                  <input
                    id="cfg-company"
                    className="input"
                    value={brand.companyName}
                    onChange={(e) => setField("companyName", e.target.value)}
                    placeholder="e.g. Acme Labs"
                  />
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-comp-accent">Brand Accent Color</label>
                    <input
                      id="cfg-comp-accent"
                      type="color"
                      className="input color-input"
                      value={brand.companyAccentColor}
                      onChange={(e) => setField("companyAccentColor", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Company Logo (PNG/SVG)</label>
                    <div className="logo-upload-row">
                      <button
                        type="button"
                        className="upload-btn"
                        onClick={() => companyLogoInput.current?.click()}
                      >
                        <Upload size={13} />
                        <span>{brand.companyLogoUrl ? "Replace" : "Upload"}</span>
                      </button>
                      {brand.companyLogoUrl && (
                        <button
                          type="button"
                          className="upload-btn"
                          onClick={() => setField("companyLogoUrl", "")}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                      <input
                        ref={companyLogoInput}
                        type="file"
                        accept="image/*"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadImage(f, (u) => setField("companyLogoUrl", u));
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="brand-group">
                <div className="brand-group-head">
                  <h3>&ldquo;Sponsored by&rdquo; Section</h3>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={brand.showSponsor}
                      onChange={(e) => setField("showSponsor", e.target.checked)}
                    />
                    <span>Show Sponsor</span>
                  </label>
                </div>

                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-sponsor-prefix">Prefix Text</label>
                    <input
                      id="cfg-sponsor-prefix"
                      className="input"
                      value={brand.sponsorPrefix}
                      onChange={(e) => setField("sponsorPrefix", e.target.value)}
                      placeholder="Sponsored by"
                      disabled={!brand.showSponsor}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-sponsor-name">Sponsor Name</label>
                    <input
                      id="cfg-sponsor-name"
                      className="input"
                      value={brand.sponsorName}
                      onChange={(e) => setField("sponsorName", e.target.value)}
                      placeholder="e.g. CloudPartner"
                      disabled={!brand.showSponsor}
                    />
                  </div>
                </div>

                <div className="field">
                  <label>Sponsor Logo (Optional — defaults to clean badge + text)</label>
                  <div className="logo-upload-row">
                    <button
                      type="button"
                      className="upload-btn"
                      disabled={!brand.showSponsor}
                      onClick={() => sponsorLogoInput.current?.click()}
                    >
                      <Upload size={13} />
                      <span>{brand.sponsorLogoUrl ? "Replace Sponsor Logo" : "Upload Sponsor Logo"}</span>
                    </button>
                    {brand.sponsorLogoUrl && (
                      <button
                        type="button"
                        className="upload-btn"
                        onClick={() => setField("sponsorLogoUrl", "")}
                      >
                        <Trash2 size={13} />
                        <span>Clear</span>
                      </button>
                    )}
                    <input
                      ref={sponsorLogoInput}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadImage(f, (u) => setField("sponsorLogoUrl", u));
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "event" && (
            <div className="brand-grid">
              <div className="brand-group">
                <h3>Event Identity</h3>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-evt-title">Hackathon Name</label>
                    <input
                      id="cfg-evt-title"
                      className="input"
                      value={brand.eventTitle}
                      onChange={(e) => setField("eventTitle", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-evt-ed">Edition / Season</label>
                    <input
                      id="cfg-evt-ed"
                      className="input"
                      value={brand.eventEdition}
                      onChange={(e) => setField("eventEdition", e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cfg-evt-tag">Tagline</label>
                  <input
                    id="cfg-evt-tag"
                    className="input"
                    value={brand.eventTagline}
                    onChange={(e) => setField("eventTagline", e.target.value)}
                  />
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-h-left">Window Top-Left</label>
                    <input
                      id="cfg-h-left"
                      className="input"
                      value={brand.heroLabelLeft}
                      onChange={(e) => setField("heroLabelLeft", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-h-right">Window Top-Right</label>
                    <input
                      id="cfg-h-right"
                      className="input"
                      value={brand.heroLabelRight}
                      onChange={(e) => setField("heroLabelRight", e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label>Custom Event Hero Artwork (Optional PNG/SVG)</label>
                  <div className="logo-upload-row">
                    <button
                      type="button"
                      className="upload-btn"
                      onClick={() => eventLogoInput.current?.click()}
                    >
                      <Upload size={13} />
                      <span>{brand.eventLogoUrl ? "Replace Artwork" : "Upload Artwork"}</span>
                    </button>
                    {brand.eventLogoUrl && (
                      <button
                        type="button"
                        className="upload-btn"
                        onClick={() => setField("eventLogoUrl", "")}
                      >
                        <Trash2 size={13} />
                        <span>Clear</span>
                      </button>
                    )}
                    <input
                      ref={eventLogoInput}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadImage(f, (u) => setField("eventLogoUrl", u));
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="brand-group">
                <h3>Badge Details, Pass ID &amp; Venue</h3>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-access">Top Badge Pill</label>
                    <input
                      id="cfg-access"
                      className="input"
                      value={brand.accessLabel}
                      onChange={(e) => setField("accessLabel", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-dates">Dates</label>
                    <input
                      id="cfg-dates"
                      className="input"
                      value={brand.eventDates}
                      onChange={(e) => setField("eventDates", e.target.value)}
                    />
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-prefix">Pass ID Prefix</label>
                    <input
                      id="cfg-prefix"
                      className="input"
                      value={brand.passIdPrefix}
                      onChange={(e) => setField("passIdPrefix", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-season">Back Season Label</label>
                    <input
                      id="cfg-season"
                      className="input"
                      value={brand.seasonLabel}
                      onChange={(e) => setField("seasonLabel", e.target.value)}
                    />
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-venue-lbl">Venue Label</label>
                    <input
                      id="cfg-venue-lbl"
                      className="input"
                      value={brand.venueSectionLabel}
                      onChange={(e) => setField("venueSectionLabel", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-venue">Venue Name</label>
                    <input
                      id="cfg-venue"
                      className="input"
                      value={brand.venueName}
                      onChange={(e) => setField("venueName", e.target.value)}
                    />
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-venue-status">Venue Status Pill</label>
                    <input
                      id="cfg-venue-status"
                      className="input"
                      value={brand.venueStatusBadge}
                      onChange={(e) => setField("venueStatusBadge", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-verify">Verify Domain</label>
                    <input
                      id="cfg-verify"
                      className="input"
                      value={brand.verifyUrl}
                      onChange={(e) => setField("verifyUrl", e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cfg-qr">QR Code Base URL</label>
                  <input
                    id="cfg-qr"
                    className="input"
                    value={brand.qrBaseUrl}
                    onChange={(e) => setField("qrBaseUrl", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {tab === "cities" && (
            <div className="brand-grid">
              <div className="brand-group">
                <h3>Cities / Tracks &amp; Attendee Defaults</h3>
                <div className="field">
                  <label htmlFor="cfg-cities">Cities or Tracks (comma separated)</label>
                  <input
                    id="cfg-cities"
                    className="input"
                    value={brand.cities.join(", ")}
                    onChange={(e) => {
                      const list = e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      setField("cities", list.length > 0 ? list : ["Main Hall"]);
                    }}
                  />
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-cities-lbl">Footer Count Label</label>
                    <input
                      id="cfg-cities-lbl"
                      className="input"
                      value={brand.citiesFooterLabel}
                      onChange={(e) => setField("citiesFooterLabel", e.target.value)}
                      placeholder="{count} CITIES"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-def-name">Default Attendee Name</label>
                    <input
                      id="cfg-def-name"
                      className="input"
                      value={brand.defaultFullName}
                      onChange={(e) => setField("defaultFullName", e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cfg-roles">Allowed Roles (comma separated)</label>
                  <input
                    id="cfg-roles"
                    className="input"
                    value={brand.roles.join(", ")}
                    onChange={(e) => {
                      const list = e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      setField("roles", list.length > 0 ? list : ["Hackathon Builder"]);
                    }}
                  />
                </div>
                <div className="brand-group-head" style={{ marginTop: 4 }}>
                  <span style={{ fontSize: 12.5, color: "#b4b4bc" }}>
                    Allow attendees to pick/change Role in the Card tab
                  </span>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={brand.allowRoleEdit}
                      onChange={(e) => setField("allowRoleEdit", e.target.checked)}
                    />
                    <span>Editable Role</span>
                  </label>
                </div>
              </div>

              <div className="brand-group">
                <h3>Back Disclaimer &amp; LinkedIn Share Post</h3>
                <div className="field">
                  <label htmlFor="cfg-disclaimer">Back Card Legal / Credential Text</label>
                  <textarea
                    id="cfg-disclaimer"
                    className="input textarea-input"
                    rows={3}
                    value={brand.footerDisclaimer}
                    onChange={(e) => setField("footerDisclaimer", e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cfg-li">
                    LinkedIn Post Template (supports {"{eventTitle}"}, {"{city}"}, {"{venueName}"}, {"{companyName}"}, {"{sponsorName}"})
                  </label>
                  <textarea
                    id="cfg-li"
                    className="input textarea-input"
                    rows={5}
                    value={brand.linkedinShareTemplate}
                    onChange={(e) => setField("linkedinShareTemplate", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {tab === "partners" && (
            <div className="brand-grid">
              <div className="brand-group">
                <div className="brand-group-head">
                  <h3>Proud Partners Strip (PNG / GIF Export)</h3>
                  <button type="button" className="upload-btn" onClick={addPartner}>
                    <Plus size={13} />
                    <span>Add Partner</span>
                  </button>
                </div>
                <div className="field">
                  <label htmlFor="cfg-partners-title">Strip Caption</label>
                  <input
                    id="cfg-partners-title"
                    className="input"
                    value={brand.partnersStripTitle}
                    onChange={(e) => setField("partnersStripTitle", e.target.value)}
                  />
                </div>
                <div className="partners-list">
                  {brand.partners.map((partner, idx) => (
                    <div key={partner.id} className="partner-row">
                      <input
                        className="input"
                        value={partner.name}
                        onChange={(e) => updatePartner(idx, { name: e.target.value })}
                        placeholder="Partner name"
                      />
                      <label className="upload-btn compact-upload">
                        <Upload size={13} />
                        <span>{partner.logoUrl ? "Logo ✓" : "Logo"}</span>
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              void handleUploadImage(f, (u) =>
                                updatePartner(idx, { logoUrl: u }),
                              );
                            }
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${partner.name}`}
                        onClick={() => removePartner(idx)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="brand-group">
                <div className="brand-group-head">
                  <h3>Top Header Bar</h3>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={brand.showHeader}
                      onChange={(e) => setField("showHeader", e.target.checked)}
                    />
                    <span>Show Header</span>
                  </label>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-cta-label">Register Button Label</label>
                    <input
                      id="cfg-cta-label"
                      className="input"
                      value={brand.ctaLabel}
                      onChange={(e) => setField("ctaLabel", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-cta-url">Register Button URL</label>
                    <input
                      id="cfg-cta-url"
                      className="input"
                      value={brand.ctaUrl}
                      onChange={(e) => setField("ctaUrl", e.target.value)}
                    />
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="cfg-back-lbl">Stage Back Pill Label</label>
                    <input
                      id="cfg-back-lbl"
                      className="input"
                      value={brand.backLinkLabel}
                      onChange={(e) => setField("backLinkLabel", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-back-url">Back Link URL</label>
                    <input
                      id="cfg-back-url"
                      className="input"
                      value={brand.backLinkUrl}
                      onChange={(e) => setField("backLinkUrl", e.target.value)}
                    />
                  </div>
                </div>
                {importError && <p className="brand-error">{importError}</p>}
              </div>
            </div>
          )}

          {tab === "cloud" && (
            <div className="brand-grid">
              <div className="brand-group">
                <div className="brand-group-head">
                  <h3>Multi-Hackathon Cloud Workspace</h3>
                  <span className={`cloud-status-badge ${supabaseReady ? "ready" : "offline"}`}>
                    {supabaseReady ? <Cloud size={13} /> : <CloudOff size={13} />}
                    <span>{supabaseReady ? "Supabase Connected" : "Setup Required"}</span>
                  </span>
                </div>

                {!supabaseReady && (
                  <div className="cloud-setup-box">
                    <p>
                      To let any hackathon-conducting body publish a shared link that persists across all browsers &amp; attendees:
                    </p>
                    <ol>
                      <li>Run <code>supabase/schema.sql</code> in your Supabase SQL Editor.</li>
                      <li>Add <code>SUPABASE_URL</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> in Vercel Environment Variables (or local <code>.env</code>).</li>
                      <li>Deploy on Vercel — every hackathon gets its own URL + atomic Pass ID counter.</li>
                    </ol>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="cfg-slug">Hackathon URL Slug</label>
                  <input
                    id="cfg-slug"
                    className="input"
                    value={slugInput}
                    onChange={(e) => setSlugInput(normalizeSlug(e.target.value))}
                    placeholder={normalizeSlug(brand.eventTitle) || "my-hackathon-2027"}
                    disabled={Boolean(activeOrgSlug)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="cfg-pin">Organizer Edit PIN (min 4 chars)</label>
                  <input
                    id="cfg-pin"
                    type="password"
                    className="input"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="Protects this hackathon from unauthorized edits"
                  />
                </div>

                <div className="cloud-btn-row">
                  {!activeOrgSlug ? (
                    <button
                      type="button"
                      className="solid-btn"
                      disabled={!supabaseReady || cloudBusy}
                      onClick={() => void handlePublishNew()}
                    >
                      <Cloud size={14} />
                      <span>{cloudBusy ? "Publishing..." : "Publish & Get Share Link"}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="solid-btn"
                        disabled={!supabaseReady || cloudBusy}
                        onClick={() => void handleSaveCloudUpdates()}
                      >
                        <Cloud size={14} />
                        <span>{cloudBusy ? "Saving..." : "Save Updates to Cloud"}</span>
                      </button>
                      <button
                        type="button"
                        className="ghost-btn"
                        onClick={onDisconnectCloud}
                      >
                        <span>Switch to Local Draft</span>
                      </button>
                    </>
                  )}
                </div>

                {cloudError && <p className="brand-error">{cloudError}</p>}
                {cloudSuccess && <p className="brand-success">{cloudSuccess}</p>}
              </div>

              <div className="brand-group">
                <h3>Share Links &amp; Load Existing Hackathon</h3>

                {shareLinks ? (
                  <div className="share-links-stack">
                    <div className="share-link-card">
                      <div className="share-link-head">
                        <span>Attendee Link (Locked Branding)</span>
                        <a
                          href={shareLinks.attendeeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="share-ext-link"
                        >
                          <ExternalLink size={12} />
                        </a>
                      </div>
                      <div className="share-link-row">
                        <input
                          className="input"
                          readOnly
                          value={shareLinks.attendeeUrl}
                        />
                        <button
                          type="button"
                          className="ghost-btn"
                          onClick={() => void copyShareUrl("attendee", shareLinks.attendeeUrl)}
                        >
                          {copiedLink === "attendee" ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedLink === "attendee" ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    </div>

                    <div className="share-link-card">
                      <div className="share-link-head">
                        <span>Organizer Link (Can Edit with PIN)</span>
                      </div>
                      <div className="share-link-row">
                        <input
                          className="input"
                          readOnly
                          value={shareLinks.organizerUrl}
                        />
                        <button
                          type="button"
                          className="ghost-btn"
                          onClick={() => void copyShareUrl("organizer", shareLinks.organizerUrl)}
                        >
                          {copiedLink === "organizer" ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedLink === "organizer" ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="cloud-hint">
                    Publish a hackathon slug on the left to generate shareable Attendee &amp; Organizer links backed by Supabase.
                  </p>
                )}

                <div className="divider" style={{ margin: "6px 0" }} />

                <div className="field">
                  <label htmlFor="cfg-load-slug">Load Existing Hackathon by Slug</label>
                  <div className="share-link-row">
                    <input
                      id="cfg-load-slug"
                      className="input"
                      value={loadSlugInput}
                      onChange={(e) => setLoadSlugInput(e.target.value)}
                      placeholder="e.g. my-hackathon-2027"
                    />
                    <button
                      type="button"
                      className="ghost-btn"
                      disabled={!supabaseReady || cloudBusy}
                      onClick={() => void handleLoadSlug()}
                    >
                      <span>Load</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="brand-modal-footer">
          <div className="brand-footer-left">
            <button type="button" className="ghost-btn" onClick={onReset}>
              <RotateCcw size={14} />
              <span>Reset Defaults</span>
            </button>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => configJsonInput.current?.click()}
            >
              <Upload size={14} />
              <span>Import JSON</span>
            </button>
            <input
              ref={configJsonInput}
              type="file"
              accept="application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportJson(f);
              }}
            />
          </div>

          <div className="brand-footer-right">
            <button type="button" className="ghost-btn" onClick={handleDownloadJson}>
              <Download size={14} />
              <span>Export JSON</span>
            </button>
            <button type="button" className="ghost-btn" onClick={() => void handleCopyConfigTs()}>
              {copiedTs ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedTs ? "Copied TS!" : "Copy Config TS"}</span>
            </button>
            <button type="button" className="solid-btn" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
