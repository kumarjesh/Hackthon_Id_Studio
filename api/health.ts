import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getSupabaseAdmin, isSupabaseConfigured, sendJson } from "./_lib.js";

function getHeader(headers: VercelRequest["headers"], name: string): string {
  const raw = headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] ?? "";
  return typeof raw === "string" ? raw : "";
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }

  const configured = isSupabaseConfigured();
  const pingParam = Array.isArray(req.query.ping)
    ? req.query.ping[0]
    : req.query.ping;
  const userAgent = getHeader(req.headers, "user-agent");
  const isVercelCron =
    userAgent.startsWith("vercel-cron/") ||
    getHeader(req.headers, "x-vercel-cron-schedule").length > 0;
  const shouldPingDb =
    pingParam === "1" || pingParam === "true" || isVercelCron;

  if (!shouldPingDb) {
    sendJson(res, 200, {
      ok: true,
      supabaseConfigured: configured,
      message: configured
        ? "Supabase multi-hackathon backend connected."
        : "Supabase environment variables (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are not configured yet.",
    });
    return;
  }

  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const auth = getHeader(req.headers, "authorization");
    if (auth !== `Bearer ${cronSecret}`) {
      sendJson(res, 401, { ok: false, error: "Unauthorized cron ping." });
      return;
    }
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    sendJson(res, 200, {
      ok: true,
      supabaseConfigured: false,
      keepAlive: "skipped",
      message:
        "Supabase environment variables are not configured; keep-alive skipped.",
    });
    return;
  }

  const startedAt = Date.now();
  const { error } = await supabase.from("hackathons").select("slug").limit(1);
  const latencyMs = Date.now() - startedAt;

  if (error) {
    sendJson(res, 502, {
      ok: false,
      supabaseConfigured: true,
      keepAlive: "failed",
      latencyMs,
      error: error.message,
    });
    return;
  }

  sendJson(res, 200, {
    ok: true,
    supabaseConfigured: true,
    keepAlive: "ok",
    latencyMs,
    timestamp: new Date().toISOString(),
    message: "Supabase keep-alive query succeeded.",
  });
}
