import React from "react";
import { AlertTriangle, Cloud, SlidersHorizontal } from "lucide-react";
import { HackathonBrandConfig } from "../config/hackathonConfig";
import { QuotaSeverity } from "../utils/localPersistence";

interface SiteHeaderProps {
  brand: HackathonBrandConfig;
  attendeeMode?: boolean;
  activeOrgSlug?: string | null;
  quotaSeverity?: QuotaSeverity;
  onOpenBrandCustomizer: () => void;
}

export const SiteHeader: React.FC<SiteHeaderProps> = ({
  brand,
  attendeeMode = false,
  activeOrgSlug = null,
  quotaSeverity = "ok",
  onOpenBrandCustomizer,
}) => {
  if (!brand.showHeader) return null;

  const hasStorageWarn =
    quotaSeverity === "warning" ||
    quotaSeverity === "critical" ||
    quotaSeverity === "unavailable";

  return (
    <header className="site-header">
      <div className="w nav">
        <a
          className="logos"
          href={brand.backLinkUrl || "#top"}
          aria-label={`${brand.companyName}${brand.showSponsor ? ` and ${brand.sponsorName}` : ""} home`}
        >
          {brand.companyLogoUrl ? (
            <img
              src={brand.companyLogoUrl}
              alt={brand.companyName}
              className="brand-logo brand-logo-company"
            />
          ) : (
            <span className="brand-lockup-fallback">
              <span
                className="brand-mark-bars"
                style={{ color: brand.companyAccentColor || "#1b73e8" }}
                aria-hidden="true"
              >
                <i className="b1" />
                <i className="b2" />
                <i className="b3" />
              </span>
              <span className="brand-name-text">{brand.companyName}</span>
            </span>
          )}

          {brand.showSponsor && (
            <>
              <i className="logo-divider" aria-hidden="true" />
              {brand.sponsorLogoUrl ? (
                <span className="sponsor-lockup">
                  {brand.sponsorPrefix && (
                    <span className="sponsor-prefix-text">{brand.sponsorPrefix}</span>
                  )}
                  <img
                    src={brand.sponsorLogoUrl}
                    alt={`${brand.sponsorPrefix} ${brand.sponsorName}`}
                    className="brand-logo brand-logo-sponsor"
                  />
                </span>
              ) : (
                <span className="sponsor-lockup">
                  {brand.sponsorPrefix && (
                    <span className="sponsor-prefix-text">{brand.sponsorPrefix}</span>
                  )}
                  <span className="sponsor-name-row">
                    <span className="sponsor-grid-icon" aria-hidden="true">
                      <span style={{ background: "#F25022" }} />
                      <span style={{ background: "#7FBA00" }} />
                      <span style={{ background: brand.companyAccentColor || "#1b73e8" }} />
                      <span style={{ background: "#FFB900" }} />
                    </span>
                    <span className="sponsor-name-text">{brand.sponsorName}</span>
                  </span>
                </span>
              )}
            </>
          )}
        </a>

        <nav className="links" aria-label="Main">
          {brand.navLinks.map((item, idx) => (
            <a key={`${item.label}-${idx}`} href={item.href}>
              {item.label}
            </a>
          ))}
        </nav>

        <div className="nav-right-actions">
          {!attendeeMode && (
            <button
              type="button"
              className={`customize-brand-pill ${hasStorageWarn ? "has-warn" : ""}`}
              onClick={onOpenBrandCustomizer}
              title="Customize company name, Sponsored by, IndexedDB storage & Supabase Cloud link"
            >
              {hasStorageWarn ? (
                <AlertTriangle size={14} strokeWidth={2} color="#d97706" />
              ) : activeOrgSlug ? (
                <Cloud size={14} strokeWidth={2} color="#1b73e8" />
              ) : (
                <SlidersHorizontal size={14} strokeWidth={1.9} />
              )}
              <span>
                {activeOrgSlug ? `Event: ${activeOrgSlug}` : "Customize Event"}
              </span>
            </button>
          )}
          {brand.ctaLabel && (
            <a href={brand.ctaUrl || "#register"} className="btn">
              {brand.ctaLabel}
            </a>
          )}
        </div>
      </div>
    </header>
  );
};
