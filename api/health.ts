import type { VercelRequest, VercelResponse } from "@vercel/node";
import { isSupabaseConfigured, sendJson } from "./_lib.js";

export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (req.method !== "GET") {
    sendJson(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }
  const configured = isSupabaseConfigured();
  sendJson(res, 200, {
    ok: true,
    supabaseConfigured: configured,
    message: configured
      ? "Supabase multi-hackathon backend connected."
      : "Supabase environment variables (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are not configured yet.",
  });
}
