import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  formatPassCode,
  getSupabaseAdmin,
  parseJsonBody,
  sendJson,
  validateSlug,
} from "./_lib.js";

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    sendJson(res, 503, { error: "Supabase backend not configured." });
    return;
  }

  if (req.method === "GET") {
    const slug = validateSlug(req.query.slug);
    if (!slug) {
      sendJson(res, 400, { error: "Invalid or missing hackathon slug." });
      return;
    }

    const { data, error } = await supabase
      .from("hackathons")
      .select("slug, config, next_pass_number")
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      sendJson(res, 500, { error: error.message });
      return;
    }
    if (!data) {
      sendJson(res, 404, { error: `Hackathon "${slug}" not found.` });
      return;
    }

    const cfg = (data.config ?? {}) as Record<string, unknown>;
    const prefix =
      typeof cfg.passIdPrefix === "string" ? cfg.passIdPrefix : "HT-S1";

    sendJson(res, 200, {
      source: "supabase",
      slug: data.slug,
      nextNumber: data.next_pass_number,
      passId: formatPassCode(prefix, data.next_pass_number),
    });
    return;
  }

  if (req.method === "POST") {
    const body = await parseJsonBody(req);
    if (!body) {
      sendJson(res, 400, { error: "Invalid JSON body." });
      return;
    }

    const slug = validateSlug(body.slug);
    if (!slug) {
      sendJson(res, 400, { error: "Invalid or missing hackathon slug." });
      return;
    }

    const { data: row, error: fetchErr } = await supabase
      .from("hackathons")
      .select("config")
      .eq("slug", slug)
      .maybeSingle();

    if (fetchErr) {
      sendJson(res, 500, { error: fetchErr.message });
      return;
    }
    if (!row) {
      sendJson(res, 404, { error: `Hackathon "${slug}" not found.` });
      return;
    }

    const cfg = (row.config ?? {}) as Record<string, unknown>;
    const prefix =
      typeof cfg.passIdPrefix === "string" ? cfg.passIdPrefix : "HT-S1";

    const holderName =
      typeof body.holderName === "string" ? body.holderName.trim() : "";
    const role = typeof body.role === "string" ? body.role.trim() : "";
    const city = typeof body.city === "string" ? body.city.trim() : "";

    const { data: rpcRows, error: rpcErr } = await supabase.rpc(
      "allocate_next_pass_id",
      {
        p_slug: slug,
        p_prefix: prefix,
        p_holder_name: holderName || null,
        p_role: role || null,
        p_city: city || null,
      },
    );

    if (rpcErr) {
      sendJson(res, 500, { error: rpcErr.message });
      return;
    }

    const result = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
    if (!result) {
      sendJson(res, 500, { error: "Failed to allocate Pass ID." });
      return;
    }

    sendJson(res, 200, {
      source: "supabase",
      slug,
      currentNumber: result.current_number,
      nextNumber: result.next_number,
      passId: result.pass_id,
      nextPassId: result.next_pass_id,
    });
    return;
  }

  sendJson(res, 405, { error: "Method not allowed" });
}
