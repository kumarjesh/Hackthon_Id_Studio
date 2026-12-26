import {
  HackathonBrandConfig,
  mergeWithDefaultBrandConfig,
} from "../config/hackathonConfig";

export interface RouteContext {
  orgSlug: string | null;
  attendeeMode: boolean;
}

export interface CloudHealthResponse {
  ok: boolean;
  supabaseConfigured: boolean;
  message?: string;
}

export interface CloudHackathonRecord {
  slug: string;
  config: HackathonBrandConfig;
  nextPassNumber: number;
  updatedAt?: string;
}

export interface CloudPassAllocation {
  source: "supabase";
  slug: string;
  currentNumber: number;
  nextNumber: number;
  passId: string;
  nextPassId: string;
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function readRouteContext(): RouteContext {
  if (typeof window === "undefined") {
    return { orgSlug: null, attendeeMode: false };
  }
  const url = new URL(window.location.href);
  const queryOrg = url.searchParams.get("org") || url.searchParams.get("event");
  let pathOrg: string | null = null;
  const match = /^\/h\/([a-zA-Z0-9_-]+)\/?$/.exec(url.pathname);
  if (match) pathOrg = match[1];

  const rawSlug = queryOrg || pathOrg;
  const orgSlug = rawSlug ? normalizeSlug(rawSlug) : null;
  const attendeeMode =
    url.searchParams.get("attendee") === "1" ||
    url.searchParams.get("mode") === "attendee";

  return {
    orgSlug: orgSlug && orgSlug.length >= 3 ? orgSlug : null,
    attendeeMode,
  };
}

export function updateUrlOrgSlug(slug: string | null): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (slug) {
    url.searchParams.set("org", slug);
  } else {
    url.searchParams.delete("org");
    url.searchParams.delete("event");
    if (/^\/h\/[^/]+/.test(url.pathname)) {
      url.pathname = "/";
    }
  }
  window.history.replaceState({}, "", url.toString());
}

export function buildShareUrls(slug: string): {
  attendeeUrl: string;
  organizerUrl: string;
} {
  const base =
    typeof window !== "undefined"
      ? `${window.location.origin}/`
      : "https://your-app.vercel.app/";
  const clean = encodeURIComponent(normalizeSlug(slug));
  return {
    attendeeUrl: `${base}?org=${clean}&attendee=1`,
    organizerUrl: `${base}?org=${clean}`,
  };
}

async function fetchJsonSafe<T>(
  input: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  try {
    const res = await fetch(input, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("application/json")) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: "Backend API endpoint not available in this static preview.",
      };
    }
    const body = (await res.json()) as T & { error?: string };
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: body,
        error: body.error || `Request failed (${res.status})`,
      };
    }
    return { ok: true, status: res.status, data: body };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function checkCloudHealth(): Promise<CloudHealthResponse> {
  const res = await fetchJsonSafe<CloudHealthResponse>("/api/health", {
    cache: "no-store",
  });
  if (!res.ok || !res.data) {
    return {
      ok: false,
      supabaseConfigured: false,
      message: res.error,
    };
  }
  return res.data;
}

export async function fetchCloudHackathon(slug: string): Promise<{
  ok: boolean;
  status: number;
  record?: CloudHackathonRecord;
  error?: string;
}> {
  const res = await fetchJsonSafe<{
    slug: string;
    config: Partial<HackathonBrandConfig>;
    nextPassNumber: number;
    updatedAt?: string;
  }>(`/api/hackathons?slug=${encodeURIComponent(slug)}`, {
    cache: "no-store",
  });
  if (!res.ok || !res.data) {
    return { ok: false, status: res.status, error: res.error };
  }
  return {
    ok: true,
    status: res.status,
    record: {
      slug: res.data.slug,
      config: mergeWithDefaultBrandConfig(res.data.config),
      nextPassNumber: res.data.nextPassNumber ?? 1001,
      updatedAt: res.data.updatedAt,
    },
  };
}

export async function createCloudHackathon(params: {
  slug: string;
  adminPin: string;
  config: HackathonBrandConfig;
}): Promise<{
  ok: boolean;
  status: number;
  record?: CloudHackathonRecord;
  error?: string;
}> {
  const res = await fetchJsonSafe<{
    slug: string;
    config: Partial<HackathonBrandConfig>;
    nextPassNumber: number;
    updatedAt?: string;
  }>("/api/hackathons", {
    method: "POST",
    body: JSON.stringify(params),
  });
  if (!res.ok || !res.data) {
    return { ok: false, status: res.status, error: res.error };
  }
  return {
    ok: true,
    status: res.status,
    record: {
      slug: res.data.slug,
      config: mergeWithDefaultBrandConfig(res.data.config),
      nextPassNumber: res.data.nextPassNumber ?? 1001,
      updatedAt: res.data.updatedAt,
    },
  };
}

export async function updateCloudHackathon(params: {
  slug: string;
  adminPin: string;
  config: HackathonBrandConfig;
}): Promise<{
  ok: boolean;
  status: number;
  record?: CloudHackathonRecord;
  error?: string;
}> {
  const res = await fetchJsonSafe<{
    slug: string;
    config: Partial<HackathonBrandConfig>;
    nextPassNumber: number;
    updatedAt?: string;
  }>("/api/hackathons", {
    method: "PUT",
    body: JSON.stringify(params),
  });
  if (!res.ok || !res.data) {
    return { ok: false, status: res.status, error: res.error };
  }
  return {
    ok: true,
    status: res.status,
    record: {
      slug: res.data.slug,
      config: mergeWithDefaultBrandConfig(res.data.config),
      nextPassNumber: res.data.nextPassNumber ?? 1001,
      updatedAt: res.data.updatedAt,
    },
  };
}

export async function fetchCloudNextPassId(slug: string): Promise<{
  nextNumber: number;
  passId: string;
} | null> {
  const res = await fetchJsonSafe<{
    source: string;
    nextNumber: number;
    passId: string;
  }>(`/api/next-pass-id?slug=${encodeURIComponent(slug)}`, {
    cache: "no-store",
  });
  if (!res.ok || !res.data || res.data.source !== "supabase") return null;
  return {
    nextNumber: res.data.nextNumber,
    passId: res.data.passId,
  };
}

export async function allocateCloudNextPassId(params: {
  slug: string;
  holderName: string;
  role: string;
  city: string;
}): Promise<CloudPassAllocation | null> {
  const res = await fetchJsonSafe<CloudPassAllocation>("/api/next-pass-id", {
    method: "POST",
    body: JSON.stringify(params),
  });
  if (!res.ok || !res.data || res.data.source !== "supabase") return null;
  return res.data;
}
