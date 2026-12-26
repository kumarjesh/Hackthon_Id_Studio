export type CardOrientation = "portrait" | "landscape";
export type CardLayout = "pass" | "staff";
export type ThemeId = "ice" | "obsidian" | "titanium";
export type FinishId = "default" | "glossy" | "matte" | "holographic" | "metallic";
export type MetalId = "silver" | "gold" | "graphite";
export type AnchorId = "left" | "center" | "right";
export type ImageFitMode = "cover" | "contain";

export interface PartnerEntry {
  id: string;
  name: string;
  logoUrl?: string;
}

export interface NavLinkItem {
  label: string;
  href: string;
}

export interface AccentSwatch {
  id: string;
  label: string;
  value: string;
}

export interface HackathonBrandConfig {
  // Primary Organizer / Company Branding
  companyName: string;
  companyMarkText: string;
  companyLogoUrl: string;
  companyAccentColor: string;

  // "Sponsored by" Branding
  showSponsor: boolean;
  sponsorPrefix: string;
  sponsorName: string;
  sponsorLogoUrl: string;

  // Hackathon / Event Identity
  eventTitle: string;
  eventEdition: string;
  eventTagline: string;
  eventLogoUrl: string;
  heroLabelLeft: string;
  heroLabelRight: string;
  accessLabel: string;
  eventDates: string;
  eventFormat: string;
  seasonLabel: string;

  // Badge Serial, Verification & Venue
  passIdPrefix: string;
  passIdStartNumber: number;
  verifyUrl: string;
  qrBaseUrl: string;
  venueSectionLabel: string;
  venueName: string;
  venueStatusBadge: string;
  footerDisclaimer: string;

  // Cities / Tracks & Roles
  cities: string[];
  citiesFooterLabel: string;
  roles: string[];
  defaultRole: string;
  allowRoleEdit: boolean;

  // Defaults for Attendee Card
  defaultFullName: string;
  defaultCity: string;
  defaultTheme: ThemeId;
  defaultAccent: string;

  // Header & Navigation
  showHeader: boolean;
  backLinkLabel: string;
  backLinkUrl: string;
  navLinks: NavLinkItem[];
  ctaLabel: string;
  ctaUrl: string;

  // Export Poster "Proud Partners" Strip
  partnersStripTitle: string;
  partners: PartnerEntry[];

  // Social Sharing
  linkedinShareTemplate: string;
}

export interface CardData {
  accessLabel: string;
  fullName: string;
  role: string;
  city: string;
  passId: string;
  validThru: string;
  format: string;
  season: string;
  verifyUrl: string;
  theme: ThemeId;
  accent: string;
  layout: CardLayout;
  photoUrl: string;
}

export interface LanyardSettings {
  finish: FinishId;
  metal: MetalId;
  orientation: CardOrientation;
  cornerRadius: number;
  size: number;
  anchor: AnchorId;
  strapLength: number;
  strapWidth: number;
  imageFit: ImageFitMode;
  gravity: number;
  damping: number;
  elasticity: number;
  breeze: number;
  interactive: boolean;
  intro: boolean;
}

export interface ThemePalette {
  label: string;
  cardColor: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  muted: string;
  subtle: string;
  line: string;
  windowBg: string;
  windowInk: string;
  windowMuted: string;
  stripeBg: string;
  sigBg: string;
  strapBg: string;
  strapStitch: string;
  strapDivider: string;
  logoPlate: boolean;
  isDark: boolean;
}

export const CARD_THEMES: Record<ThemeId, ThemePalette> = {
  ice: {
    label: "Ice",
    cardColor: "#f7f8fb",
    surface: "#f7f8fb",
    surfaceAlt: "#eceff5",
    ink: "#0b0e14",
    muted: "#525866",
    subtle: "#7a8191",
    line: "#dfe3ea",
    windowBg: "#070b14",
    windowInk: "#f4f7fc",
    windowMuted: "rgba(226, 232, 240, 0.62)",
    stripeBg: "#0c1018",
    sigBg: "#eceff5",
    strapBg: "#f4f6fa",
    strapStitch: "rgba(27, 115, 232, 0.34)",
    strapDivider: "rgba(15, 23, 42, 0.16)",
    logoPlate: false,
    isDark: false,
  },
  obsidian: {
    label: "Obsidian",
    cardColor: "#10131a",
    surface: "#10131a",
    surfaceAlt: "#191d28",
    ink: "#f3f5f9",
    muted: "#9ca3b2",
    subtle: "#6d7586",
    line: "rgba(243, 245, 249, 0.13)",
    windowBg: "#05080f",
    windowInk: "#f4f7fc",
    windowMuted: "rgba(226, 232, 240, 0.58)",
    stripeBg: "#06080d",
    sigBg: "#1c212e",
    strapBg: "#f4f6fa",
    strapStitch: "rgba(27, 115, 232, 0.38)",
    strapDivider: "rgba(15, 23, 42, 0.16)",
    logoPlate: true,
    isDark: true,
  },
  titanium: {
    label: "Titanium",
    cardColor: "#e1e5ec",
    surface: "#e1e5ec",
    surfaceAlt: "#d3d8e2",
    ink: "#0e1218",
    muted: "#4a5160",
    subtle: "#6f7787",
    line: "rgba(14, 18, 24, 0.14)",
    windowBg: "#080d18",
    windowInk: "#f4f7fc",
    windowMuted: "rgba(226, 232, 240, 0.62)",
    stripeBg: "#111622",
    sigBg: "#d3d8e2",
    strapBg: "#f1f3f8",
    strapStitch: "rgba(27, 115, 232, 0.34)",
    strapDivider: "rgba(15, 23, 42, 0.18)",
    logoPlate: false,
    isDark: false,
  },
};

export const ACCENT_SWATCHES: AccentSwatch[] = [
  { id: "azure", label: "Azure", value: "#1b73e8" },
  { id: "cyan", label: "Cyan", value: "#0284c7" },
  { id: "indigo", label: "Indigo", value: "#3b4fd8" },
  { id: "carbon", label: "Carbon", value: "#111318" },
];

export const FINISH_OPTIONS: { id: FinishId; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "glossy", label: "Glossy" },
  { id: "matte", label: "Matte" },
  { id: "holographic", label: "Holo" },
  { id: "metallic", label: "Metal" },
];

export const METAL_OPTIONS: { id: MetalId; label: string }[] = [
  { id: "silver", label: "Silver" },
  { id: "gold", label: "Gold" },
  { id: "graphite", label: "Graphite" },
];

export const DEFAULT_LANYARD_SETTINGS: LanyardSettings = {
  finish: "default",
  metal: "silver",
  orientation: "portrait",
  cornerRadius: 0.3,
  size: 0.62,
  anchor: "center",
  strapLength: 0.46,
  strapWidth: 0.84,
  imageFit: "cover",
  gravity: 1,
  damping: 0.5,
  elasticity: 0.5,
  breeze: 0.45,
  interactive: true,
  intro: true,
};

/**
 * Edit this default configuration directly when self-hosting for your hackathon,
 * OR customize everything live in the browser via "Customize Event" and export the JSON/TS.
 */
export const DEFAULT_BRAND_CONFIG: HackathonBrandConfig = {
  companyName: "YourCompany",
  companyMarkText: "YC",
  companyLogoUrl: "",
  companyAccentColor: "#1b73e8",

  showSponsor: true,
  sponsorPrefix: "Sponsored by",
  sponsorName: "CloudPartner",
  sponsorLogoUrl: "",

  eventTitle: "BuildTerminal",
  eventEdition: "Season 1",
  eventTagline: "A new environment for Innovation.",
  eventLogoUrl: "",
  heroLabelLeft: "HACKATHON",
  heroLabelRight: "24-HR OFFLINE",
  accessLabel: "ALL ACCESS",
  eventDates: "Mar–Apr 2027",
  eventFormat: "24-hr offline hackathon",
  seasonLabel: "Season 1 · 2027",

  passIdPrefix: "HT-S1",
  passIdStartNumber: 1001,
  verifyUrl: "hack.yourcompany.com",
  qrBaseUrl: "https://hack.yourcompany.com/",
  venueSectionLabel: "VENUE · CONFIRMED",
  venueName: "Innovation Campus",
  venueStatusBadge: "IN-PERSON",
  footerDisclaimer:
    "Official credential for {eventTitle}, {eventEdition} ({eventFormat}). Organized by {companyName}. Valid for registered builders at {venueName}.",

  cities: ["Bengaluru", "Mumbai", "Hyderabad", "Delhi NCR", "Pune"],
  citiesFooterLabel: "{count} CITIES",
  roles: [
    "Hackathon Builder",
    "Mentor",
    "Judge",
    "Organizer",
    "Volunteer",
  ],
  defaultRole: "Hackathon Builder",
  allowRoleEdit: true,

  defaultFullName: "Aarav Sharma",
  defaultCity: "Bengaluru",
  defaultTheme: "ice",
  defaultAccent: "#1b73e8",

  showHeader: true,
  backLinkLabel: "Back",
  backLinkUrl: "#top",
  navLinks: [
    { label: "About", href: "#about" },
    { label: "Tracks", href: "#tracks" },
    { label: "Schedule", href: "#schedule" },
    { label: "Partners", href: "#partners" },
    { label: "FAQs", href: "#faqs" },
  ],
  ctaLabel: "Register Now",
  ctaUrl: "#register",

  partnersStripTitle: "Proud Partners",
  partners: [
    { id: "p1", name: "CloudPartner" },
    { id: "p2", name: "DevTools Co" },
    { id: "p3", name: "AI Labs" },
    { id: "p4", name: "OpenDB" },
    { id: "p5", name: "BuildStack" },
  ],

  linkedinShareTemplate:
    "I'm officially building at {eventTitle} {eventEdition} at {venueName} - {city}!\n\nHosted by {companyName} ({sponsorPrefix} {sponsorName}).\nGet your pass at: {qrBaseUrl}\n\n#Hackathon #Builders #BuildingInPublic",
};

const BRAND_STORAGE_KEY = "hackathon_id_brand_config_v1";
const PASS_COUNTER_KEY = "hackathon_id_next_pass_num_v1";

export function formatPassId(prefix: string, num: number): string {
  const cleanPrefix = (prefix || "HT-S1").trim().replace(/-+$/, "");
  const safeNum = Math.max(0, Math.floor(Number.isFinite(num) ? num : 0));
  return `${cleanPrefix}-${String(safeNum).padStart(4, "0")}`;
}

export function mergeWithDefaultBrandConfig(
  parsed: Partial<HackathonBrandConfig>,
): HackathonBrandConfig {
  return {
    ...DEFAULT_BRAND_CONFIG,
    ...parsed,
    cities:
      Array.isArray(parsed.cities) && parsed.cities.length > 0
        ? parsed.cities
        : DEFAULT_BRAND_CONFIG.cities,
    roles:
      Array.isArray(parsed.roles) && parsed.roles.length > 0
        ? parsed.roles
        : DEFAULT_BRAND_CONFIG.roles,
    navLinks: Array.isArray(parsed.navLinks)
      ? parsed.navLinks
      : DEFAULT_BRAND_CONFIG.navLinks,
    partners: Array.isArray(parsed.partners)
      ? parsed.partners
      : DEFAULT_BRAND_CONFIG.partners,
  };
}

export function loadBrandConfig(): HackathonBrandConfig {
  try {
    const raw = window.localStorage.getItem(BRAND_STORAGE_KEY);
    if (!raw) return DEFAULT_BRAND_CONFIG;
    return mergeWithDefaultBrandConfig(
      JSON.parse(raw) as Partial<HackathonBrandConfig>,
    );
  } catch {
    return DEFAULT_BRAND_CONFIG;
  }
}

export function saveBrandConfig(config: HackathonBrandConfig): void {
  try {
    window.localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors (e.g. very large uploaded logos)
  }
}

export function resetBrandConfig(): HackathonBrandConfig {
  try {
    window.localStorage.removeItem(BRAND_STORAGE_KEY);
  } catch {
    // ignore
  }
  return DEFAULT_BRAND_CONFIG;
}

export function getNextPassCounter(startNumber: number): number {
  try {
    const raw = window.localStorage.getItem(PASS_COUNTER_KEY);
    if (raw === null) return startNumber;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : startNumber;
  } catch {
    return startNumber;
  }
}

export function advancePassCounter(startNumber: number): {
  current: number;
  next: number;
} {
  const current = getNextPassCounter(startNumber);
  const next = current + 1;
  try {
    window.localStorage.setItem(PASS_COUNTER_KEY, String(next));
  } catch {
    // ignore
  }
  return { current, next };
}

export function buildCardDataDefaults(brand: HackathonBrandConfig): CardData {
  const num = getNextPassCounter(brand.passIdStartNumber);
  return {
    accessLabel: brand.accessLabel,
    fullName: brand.defaultFullName,
    role: brand.defaultRole,
    city: brand.cities.includes(brand.defaultCity)
      ? brand.defaultCity
      : brand.cities[0] || "Bengaluru",
    passId: formatPassId(brand.passIdPrefix, num),
    validThru: brand.eventDates,
    format: brand.eventFormat,
    season: brand.seasonLabel,
    verifyUrl: brand.verifyUrl,
    theme: brand.defaultTheme,
    accent: brand.defaultAccent,
    layout: "pass",
    photoUrl: "",
  };
}

export function interpolateTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) =>
    key in vars ? vars[key] : match,
  );
}
