import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Download,
  Film,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import {
  ACCENT_SWATCHES,
  CARD_THEMES,
  CardData,
  DEFAULT_LANYARD_SETTINGS,
  FINISH_OPTIONS,
  HackathonBrandConfig,
  LanyardSettings,
  METAL_OPTIONS,
  advancePassCounter,
  buildCardDataDefaults,
  formatPassId,
  getNextPassCounter,
  interpolateTemplate,
} from "../config/hackathonConfig";
import { loadImageAsync } from "../utils/canvasHelpers";
import {
  allocateCloudNextPassId,
  fetchCloudNextPassId,
} from "../utils/cloudApi";
import {
  BrandImages,
  drawCardBack,
  drawCardFront,
  drawStrapTexture,
} from "../utils/cardRenderer";
import { downloadAnimatedGif, downloadPosterPng } from "../utils/exportPoster";
import { LanyardCanvas } from "./LanyardCanvas";

interface IdCardStudioProps {
  brand: HackathonBrandConfig;
  attendeeMode?: boolean;
  activeOrgSlug?: string | null;
  cloudPassStart?: number | null;
  onOpenBrandCustomizer: () => void;
}

type DrawerTab = "card" | "material" | "physics";
type ExportStatus = "idle" | "working" | "done";

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
  format?: (val: number) => string;
}) {
  return (
    <div className="slider-field">
      <div className="slider-head">
        <span>{label}</span>
        <span className="slider-value">
          {format ? format(value) : value.toFixed(2)}
        </span>
      </div>
      <input
        type="range"
        className="slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="toggle-row">
      <span>{label}</span>
      <button
        type="button"
        className={`toggle ${checked ? "on" : ""}`}
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
      >
        <span className="toggle-thumb" />
      </button>
    </div>
  );
}

function LinkedInWordmark() {
  return (
    <span className="linkedin-wordmark-svg" aria-label="LinkedIn">
      <span className="linkedin-word">Linked</span>
      <span className="linkedin-badge">in</span>
    </span>
  );
}

export const IdCardStudio: React.FC<IdCardStudioProps> = ({
  brand,
  attendeeMode = false,
  activeOrgSlug = null,
  cloudPassStart = null,
  onOpenBrandCustomizer,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<DrawerTab>("card");
  const [cardData, setCardData] = useState<CardData>(() =>
    buildCardDataDefaults(brand),
  );
  const [settings, setSettings] = useState<LanyardSettings>(
    DEFAULT_LANYARD_SETTINGS,
  );
  const [renderedUrls, setRenderedUrls] = useState<{
    frontUrl: string;
    backUrl: string;
    strapUrl: string;
  } | null>(null);
  const [replaySeed, setReplaySeed] = useState(0);
  const [pngState, setPngState] = useState<ExportStatus>("idle");
  const [gifState, setGifState] = useState<ExportStatus>("idle");
  const [gifPct, setGifPct] = useState(0);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const brandImgCacheRef = useRef<{
    key: string;
    images: BrandImages;
  } | null>(null);

  // Sync brand-level changes immediately into active cardData defaults when appropriate
  useEffect(() => {
    let active = true;
    const localNum = getNextPassCounter(
      cloudPassStart ?? brand.passIdStartNumber,
    );
    setCardData((prev) => ({
      ...prev,
      accessLabel: brand.accessLabel,
      validThru: brand.eventDates,
      format: brand.eventFormat,
      season: brand.seasonLabel,
      verifyUrl: brand.verifyUrl,
      passId: formatPassId(
        brand.passIdPrefix,
        cloudPassStart ?? localNum,
      ),
      city: brand.cities.includes(prev.city)
        ? prev.city
        : brand.cities[0] || brand.defaultCity,
      role: brand.allowRoleEdit
        ? prev.role || brand.defaultRole
        : brand.defaultRole,
    }));

    if (activeOrgSlug) {
      void fetchCloudNextPassId(activeOrgSlug).then((res) => {
        if (active && res) {
          setCardData((prev) => ({ ...prev, passId: res.passId }));
        }
      });
    }
    return () => {
      active = false;
    };
  }, [brand, activeOrgSlug, cloudPassStart]);

  const loadBrandImages = async (): Promise<BrandImages> => {
    const key = `${brand.companyLogoUrl}|${brand.sponsorLogoUrl}|${brand.eventLogoUrl}`;
    if (brandImgCacheRef.current?.key === key) {
      return brandImgCacheRef.current.images;
    }
    const [companyLogo, sponsorLogo, eventLogo] = await Promise.all([
      loadImageAsync(brand.companyLogoUrl),
      loadImageAsync(brand.sponsorLogoUrl),
      loadImageAsync(brand.eventLogoUrl),
    ]);
    const images: BrandImages = { companyLogo, sponsorLogo, eventLogo };
    brandImgCacheRef.current = { key, images };
    return images;
  };

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (document.fonts?.ready) await document.fonts.ready;
      const images = await loadBrandImages();
      const photo = cardData.photoUrl
        ? await loadImageAsync(cardData.photoUrl)
        : null;
      if (cancelled) return;

      const fc = document.createElement("canvas");
      const bc = document.createElement("canvas");
      const sc = document.createElement("canvas");
      drawCardFront(fc, cardData, settings.orientation, photo, brand, images);
      drawCardBack(bc, cardData, settings.orientation, brand, images);
      drawStrapTexture(sc, cardData, brand, images);

      if (!cancelled) {
        setRenderedUrls({
          frontUrl: fc.toDataURL("image/png"),
          backUrl: bc.toDataURL("image/png"),
          strapUrl: sc.toDataURL("image/png"),
        });
      }
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cardData, settings.orientation, brand]);

  const theme = CARD_THEMES[cardData.theme] || CARD_THEMES.ice;
  const setCardField = <K extends keyof CardData>(key: K, val: CardData[K]) => {
    setCardData((prev) => ({ ...prev, [key]: val }));
  };
  const setSetting = <K extends keyof LanyardSettings>(
    key: K,
    val: LanyardSettings[K],
  ) => {
    setSettings((prev) => ({ ...prev, [key]: val }));
  };

  const allocatePassForExport = async (): Promise<{
    passId: string;
    nextPassId: string;
  }> => {
    if (activeOrgSlug) {
      const cloudAlloc = await allocateCloudNextPassId({
        slug: activeOrgSlug,
        holderName: cardData.fullName || brand.defaultFullName,
        role: cardData.role || brand.defaultRole,
        city: cardData.city || brand.defaultCity,
      });
      if (cloudAlloc) {
        return {
          passId: cloudAlloc.passId,
          nextPassId: cloudAlloc.nextPassId,
        };
      }
    }
    const { current, next } = advancePassCounter(brand.passIdStartNumber);
    return {
      passId: formatPassId(brand.passIdPrefix, current),
      nextPassId: formatPassId(brand.passIdPrefix, next),
    };
  };

  const handleDownloadPng = async () => {
    if (pngState === "working") return;
    setPngState("working");
    try {
      const images = await loadBrandImages();
      const photo = cardData.photoUrl
        ? await loadImageAsync(cardData.photoUrl)
        : null;
      const { passId, nextPassId } = await allocatePassForExport();
      const exportCard: CardData = {
        ...cardData,
        passId,
      };
      await downloadPosterPng({
        cardData: exportCard,
        settings,
        brand,
        images,
        photo,
      });
      setCardData((prev) => ({
        ...prev,
        passId: nextPassId,
      }));
      setPngState("done");
      window.setTimeout(() => setPngState("idle"), 1800);
    } catch {
      setPngState("idle");
    }
  };

  const handleDownloadGif = async () => {
    if (gifState === "working") return;
    setGifState("working");
    setGifPct(0);
    try {
      const images = await loadBrandImages();
      const photo = cardData.photoUrl
        ? await loadImageAsync(cardData.photoUrl)
        : null;
      const { passId, nextPassId } = await allocatePassForExport();
      const exportCard: CardData = {
        ...cardData,
        passId,
      };
      await downloadAnimatedGif(
        {
          cardData: exportCard,
          settings,
          brand,
          images,
          photo,
        },
        (pct) => setGifPct(pct),
      );
      setCardData((prev) => ({
        ...prev,
        passId: nextPassId,
      }));
      setGifState("done");
      window.setTimeout(() => {
        setGifState("idle");
        setGifPct(0);
      }, 1800);
    } catch {
      setGifState("idle");
      setGifPct(0);
    }
  };

  const handleLinkedInShare = () => {
    const postText = interpolateTemplate(brand.linkedinShareTemplate, {
      eventTitle: brand.eventTitle,
      eventEdition: brand.eventEdition,
      city: cardData.city || brand.defaultCity,
      venueName: brand.venueName,
      companyName: brand.companyName,
      sponsorPrefix: brand.sponsorPrefix,
      sponsorName: brand.sponsorName,
      verifyUrl: brand.verifyUrl,
      qrBaseUrl: brand.qrBaseUrl,
      passId: cardData.passId,
    });
    try {
      navigator.clipboard?.writeText(postText).catch(() => {});
    } catch {
      // ignore clipboard errors
    }
    const shareUrl = `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(postText)}`;
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  };

  const handleReset = () => {
    setCardData((prev) => ({
      ...buildCardDataDefaults(brand),
      passId: prev.passId,
    }));
    setSettings(DEFAULT_LANYARD_SETTINGS);
    setReplaySeed((s) => s + 1);
  };

  return (
    <main
      id="top"
      className="app id-card-page"
      style={{ "--idc-accent": cardData.accent } as React.CSSProperties}
    >
      <aside
        className={`drawer ${drawerOpen ? "" : "closed"}`}
        aria-label="Lanyard customization"
      >
        <div className="drawer-header">
          <div className="drawer-header-meta">
            <h2 className="drawer-title">Customize badge</h2>
            <p className="drawer-subtitle">
              {cardData.passId} · {brand.verifyUrl}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn hide-mobile"
            onClick={() => setDrawerOpen(false)}
            aria-label="Hide customize panel"
            title="Hide panel"
          >
            <PanelLeftClose size={16} strokeWidth={1.7} />
          </button>
        </div>

        <div className="tabs" role="tablist">
          {(["card", "material", "physics"] as const).map((tabId) => (
            <button
              key={tabId}
              type="button"
              role="tab"
              aria-selected={activeTab === tabId}
              className={`tab ${activeTab === tabId ? "active" : ""}`}
              onClick={() => setActiveTab(tabId)}
            >
              {tabId.charAt(0).toUpperCase() + tabId.slice(1)}
            </button>
          ))}
        </div>

        <div className="drawer-body">
          {activeTab === "card" && (
            <>
              <div className="section">
                <div className="field">
                  <label htmlFor="fullName">Full name</label>
                  <input
                    id="fullName"
                    className="input"
                    placeholder="Enter your name"
                    value={cardData.fullName}
                    onChange={(e) => setCardField("fullName", e.target.value)}
                  />
                </div>

                <div className="field">
                  <button
                    type="button"
                    className="upload-btn full"
                    onClick={() => photoInputRef.current?.click()}
                  >
                    <Upload size={14} strokeWidth={1.7} />
                    <span>
                      {cardData.photoUrl
                        ? "Replace attendee photo"
                        : "Upload attendee photo"}
                    </span>
                  </button>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === "string" && reader.result) {
                          setCardData((prev) => ({
                            ...prev,
                            photoUrl: reader.result as string,
                            layout: "staff",
                          }));
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </div>

                <div className="field">
                  <label htmlFor="role">Role</label>
                  {brand.allowRoleEdit ? (
                    <select
                      id="role"
                      className="input"
                      value={cardData.role}
                      onChange={(e) => setCardField("role", e.target.value)}
                    >
                      {brand.roles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="locked-input-wrap">
                      <input
                        id="role"
                        className="input locked-input"
                        value={cardData.role}
                        readOnly
                        disabled
                        aria-readonly="true"
                      />
                      <Lock
                        size={13}
                        strokeWidth={1.8}
                        className="locked-input-icon"
                        aria-hidden="true"
                      />
                    </div>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="city">City</label>
                  <select
                    id="city"
                    className="input"
                    value={cardData.city}
                    onChange={(e) => setCardField("city", e.target.value)}
                  >
                    {brand.cities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="section">
                <span className="section-label">Orientation</span>
                <div className="segmented cols-2">
                  {(["portrait", "landscape"] as const).map((ori) => (
                    <button
                      key={ori}
                      type="button"
                      className={`seg-btn ${settings.orientation === ori ? "active" : ""}`}
                      onClick={() => setSetting("orientation", ori)}
                    >
                      {ori.charAt(0).toUpperCase() + ori.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divider" />

              <div className="section">
                <span className="section-label">Layout</span>
                <div className="segmented cols-2">
                  <button
                    type="button"
                    className={`seg-btn ${cardData.layout === "pass" ? "active" : ""}`}
                    onClick={() => setCardField("layout", "pass")}
                  >
                    Event pass
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${cardData.layout === "staff" ? "active" : ""}`}
                    onClick={() => setCardField("layout", "staff")}
                  >
                    Photo badge
                  </button>
                </div>
              </div>

              <div className="section">
                <span className="section-label">Stock</span>
                <div className="segmented cols-3">
                  {(Object.entries(CARD_THEMES) as [CardData["theme"], { label: string }][]).map(
                    ([id, t]) => (
                      <button
                        key={id}
                        type="button"
                        className={`seg-btn ${cardData.theme === id ? "active" : ""}`}
                        onClick={() => setCardField("theme", id)}
                      >
                        {t.label}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div className="section">
                <span className="section-label">Accent</span>
                <div className="swatch-row">
                  {ACCENT_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      className={`swatch ${cardData.accent.toLowerCase() === sw.value.toLowerCase() ? "active" : ""}`}
                      style={{ backgroundColor: sw.value }}
                      onClick={() => setCardField("accent", sw.value)}
                      aria-label={sw.label}
                      title={sw.label}
                    />
                  ))}
                  <label
                    className="swatch custom-swatch"
                    title="Custom accent color"
                    style={{ backgroundColor: cardData.accent }}
                  >
                    <input
                      type="color"
                      value={cardData.accent}
                      onChange={(e) => setCardField("accent", e.target.value)}
                      aria-label="Custom accent color"
                    />
                    <span className="custom-swatch-dot">+</span>
                  </label>
                </div>
              </div>
            </>
          )}

          {activeTab === "material" && (
            <>
              <div className="section">
                <span className="section-label">Finish</span>
                <div className="segmented cols-5">
                  {FINISH_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`seg-btn ${settings.finish === opt.id ? "active" : ""}`}
                      onClick={() => setSetting("finish", opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="section">
                <span className="section-label">Hardware metal</span>
                <div className="segmented cols-3">
                  {METAL_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`seg-btn ${settings.metal === opt.id ? "active" : ""}`}
                      onClick={() => setSetting("metal", opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="section">
                <span className="section-label">Anchor</span>
                <div className="segmented cols-3">
                  {(["left", "center", "right"] as const).map((anc) => (
                    <button
                      key={anc}
                      type="button"
                      className={`seg-btn ${settings.anchor === anc ? "active" : ""}`}
                      onClick={() => setSetting("anchor", anc)}
                    >
                      {anc.charAt(0).toUpperCase() + anc.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divider" />

              <div className="section">
                <SliderRow
                  label="Corner radius"
                  value={settings.cornerRadius}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => setSetting("cornerRadius", v)}
                />
                <SliderRow
                  label="Card size"
                  value={settings.size}
                  min={0.3}
                  max={0.8}
                  step={0.02}
                  onChange={(v) => setSetting("size", v)}
                />
                <SliderRow
                  label="Strap length"
                  value={settings.strapLength}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => setSetting("strapLength", v)}
                />
                <SliderRow
                  label="Strap width"
                  value={settings.strapWidth}
                  min={0.4}
                  max={2}
                  step={0.05}
                  onChange={(v) => setSetting("strapWidth", v)}
                />
              </div>
            </>
          )}

          {activeTab === "physics" && (
            <>
              <div className="section">
                <SliderRow
                  label="Gravity"
                  value={settings.gravity}
                  min={0}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => setSetting("gravity", v)}
                />
                <SliderRow
                  label="Damping"
                  value={settings.damping}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => setSetting("damping", v)}
                />
                <SliderRow
                  label="Elasticity"
                  value={settings.elasticity}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => setSetting("elasticity", v)}
                />
                <SliderRow
                  label="Breeze"
                  value={settings.breeze}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => setSetting("breeze", v)}
                />
              </div>

              <div className="divider" />

              <div className="section">
                <ToggleRow
                  label="Interactive drag and flip"
                  checked={settings.interactive}
                  onChange={(v) => setSetting("interactive", v)}
                />
                <ToggleRow
                  label="Drop-in intro animation"
                  checked={settings.intro}
                  onChange={(v) => setSetting("intro", v)}
                />
              </div>
            </>
          )}
        </div>

        <div className="drawer-footer">
          <button
            type="button"
            className="ghost-btn footer-icon-btn"
            onClick={handleReset}
            title="Reset to defaults"
            aria-label="Reset to defaults"
          >
            <RotateCcw size={14} strokeWidth={1.7} />
          </button>

          <button
            type="button"
            className="ghost-btn footer-primary-btn"
            onClick={handleDownloadPng}
            disabled={pngState === "working"}
            title="Download front and back ID cards with straps and Proud Partners strip as PNG image"
            aria-label="Download image"
          >
            {pngState === "done" ? (
              <Check size={14} strokeWidth={1.9} />
            ) : (
              <Download size={14} strokeWidth={1.8} />
            )}
            <span>
              {pngState === "working"
                ? "Saving..."
                : pngState === "done"
                  ? "Saved"
                  : "Image"}
            </span>
          </button>

          <button
            type="button"
            className="solid-btn footer-primary-btn"
            onClick={handleDownloadGif}
            disabled={gifState === "working"}
            title="Download gently swaying animated GIF of front and back ID cards with straps and Proud Partners strip"
            aria-label="Download GIF"
          >
            {gifState === "done" ? (
              <Check size={14} strokeWidth={1.9} />
            ) : (
              <Film size={14} strokeWidth={1.8} />
            )}
            <span>
              {gifState === "working"
                ? `${gifPct}%`
                : gifState === "done"
                  ? "Saved"
                  : "GIF"}
            </span>
          </button>
        </div>
      </aside>

      <div className="stage-pane">
        <div className="stage">
          {renderedUrls && (
            <LanyardCanvas
              key={replaySeed}
              frontImage={renderedUrls.frontUrl}
              backImage={renderedUrls.backUrl}
              strapImage={renderedUrls.strapUrl}
              imageFit={settings.imageFit}
              cardColor={theme.cardColor}
              orientation={settings.orientation}
              finish={settings.finish}
              cornerRadius={settings.cornerRadius}
              size={settings.size}
              anchor={settings.anchor}
              strapLength={settings.strapLength}
              strapColor={theme.strapBg}
              strapWidth={settings.strapWidth}
              metal={settings.metal}
              gravity={settings.gravity}
              damping={settings.damping}
              elasticity={settings.elasticity}
              breeze={settings.breeze}
              interactive={settings.interactive}
              intro={settings.intro}
            />
          )}
        </div>

        <div className="topbar">
          <div className="brand">
            <a className="back-pill" href={brand.backLinkUrl || "#top"}>
              <ArrowLeft size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{brand.backLinkLabel || "Back"}</span>
            </a>

            {!drawerOpen && (
              <button
                type="button"
                className="ghost-btn hide-mobile"
                onClick={() => setDrawerOpen(true)}
              >
                <PanelLeftOpen size={15} strokeWidth={1.7} />
                <span>Customize</span>
              </button>
            )}

            <button
              type="button"
              className="ghost-btn"
              onClick={() => setReplaySeed((s) => s + 1)}
              title="Replay drop-in animation"
            >
              <RotateCcw size={15} strokeWidth={1.7} />
              <span className="hide-mobile">Replay drop</span>
            </button>

            {!brand.showHeader && !attendeeMode && (
              <button
                type="button"
                className="ghost-btn"
                onClick={onOpenBrandCustomizer}
                title="Customize hackathon branding, company name & sponsors"
              >
                <SlidersHorizontal size={15} strokeWidth={1.7} />
                <span className="hide-mobile">Brand Setup</span>
              </button>
            )}

            <div className="brand-copy">
              <h1 className="brand-title">
                <span className="brand-dot" aria-hidden="true" />
                <span>
                  {brand.eventTitle}
                  {brand.eventEdition ? `, ${brand.eventEdition}` : ""}
                </span>
              </h1>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="linkedin-btn"
              onClick={handleLinkedInShare}
              aria-label="Post on LinkedIn"
              title="Create a post on LinkedIn"
            >
              <span className="hide-mobile">Post on</span>
              <LinkedInWordmark />
            </button>

            <button
              type="button"
              className="solid-btn"
              onClick={handleDownloadGif}
              disabled={gifState === "working"}
              title="Download animated GIF with gently swaying ID cards, straps, and Proud Partners strip"
            >
              {gifState === "done" ? (
                <Check size={15} strokeWidth={1.9} />
              ) : (
                <Film size={15} strokeWidth={1.8} />
              )}
              <span>
                {gifState === "working"
                  ? `Preparing ${gifPct}%`
                  : gifState === "done"
                    ? "Downloaded"
                    : "Download GIF"}
              </span>
            </button>
          </div>
        </div>

        <div className="finish-bar" role="group" aria-label="Card surface finish">
          {FINISH_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`finish-chip ${settings.finish === opt.id ? "active" : ""}`}
              onClick={() => setSetting("finish", opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <p className="hint">Drag to swing and stretch · Click to flip</p>
        <div className="meta-readout">
          {settings.orientation === "portrait" ? "2048 × 2880" : "2880 × 2048"}
        </div>
      </div>
    </main>
  );
};
