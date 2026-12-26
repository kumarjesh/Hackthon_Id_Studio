import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  MAX_CONFIG_JSON_BYTES,
  getSupabaseAdmin,
  hashAdminPin,
  parseJsonBody,
  sendJson,
  validateSlug,
  verifyAdminPin,
} from "./_lib.js";

interface HackathonRow {
  slug: string;
  admin_key_hash: string;
  config: Record<string, unknown>;
  next_pass_number: number;
  updated_at: string;
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    sendJson(res, 503, {
      error:
        "Supabase backend is not configured on this deployment. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables.",
    });
    return;
  }

  if (req.method === "GET") {
    const slug = validateSlug(req.query.slug);
    if (!slug) {
      sendJson(res, 400, {
        error:
          "Invalid or missing hackathon slug. Use 3-64 lowercase letters, numbers, or hyphens.",
      });
      return;
    }

    const { data, error } = await supabase
      .from("hackathons")
      .select("slug, config, next_pass_number, updated_at")
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      sendJson(res, 500, { error: error.message });
      return;
    }
    if (!data) {
      sendJson(res, 404, { error: `Hackathon "${slug}" was not found.` });
      return;
    }

    sendJson(res, 200, {
      slug: data.slug,
      config: data.config,
      nextPassNumber: data.next_pass_number,
      updatedAt: data.updated_at,
    });
    return;
  }

  if (req.method === "POST" || req.method === "PUT") {
    const body = await parseJsonBody(req);
    if (!body) {
      sendJson(res, 400, { error: "Invalid or oversized JSON request body." });
      return;
    }

    const slug = validateSlug(body.slug);
    if (!slug) {
      sendJson(res, 400, {
        error:
          "Hackathon slug must be 3-64 lowercase letters, numbers, or hyphens (e.g. acme-hack-2027).",
      });
      return;
    }

    const adminPin =
      typeof body.adminPin === "string" ? body.adminPin.trim() : "";
    if (adminPin.length < 4) {
      sendJson(res, 400, {
        error: "Organizer Edit PIN must be at least 4 characters.",
      });
      return;
    }

    const config = body.config;
    if (!config || typeof config !== "object" || Array.isArray(config)) {
      sendJson(res, 400, { error: "Missing or invalid config object." });
      return;
    }

    const serializedSize = Buffer.byteLength(JSON.stringify(config), "utf8");
    if (serializedSize > MAX_CONFIG_JSON_BYTES) {
      sendJson(res, 413, {
        error:
          "Brand configuration exceeds the 4 MB cloud payload limit. Please upload smaller logos.",
      });
      return;
    }

    const cfgObj = config as Record<string, unknown>;
    const startNumberRaw = Number(cfgObj.passIdStartNumber);
    const startNumber =
      Number.isFinite(startNumberRaw) && startNumberRaw >= 0
        ? Math.floor(startNumberRaw)
        : 1001;

    if (req.method === "POST") {
      const { data: existing, error: checkErr } = await supabase
        .from("hackathons")
        .select("slug")
        .eq("slug", slug)
        .maybeSingle();

      if (checkErr) {
        sendJson(res, 500, { error: checkErr.message });
        return;
      }
      if (existing) {
        sendJson(res, 409, {
          error: `Slug "${slug}" already exists. Choose another slug or use Save Changes with its Edit PIN.`,
        });
        return;
      }

      const { data: inserted, error: insertErr } = await supabase
        .from("hackathons")
        .insert({
          slug,
          admin_key_hash: hashAdminPin(adminPin),
          config: cfgObj,
          next_pass_number: startNumber,
        })
        .select("slug, config, next_pass_number, updated_at")
        .single();

      if (insertErr) {
        sendJson(res, 500, { error: insertErr.message });
        return;
      }

      sendJson(res, 201, {
        slug: inserted.slug,
        config: inserted.config,
        nextPassNumber: inserted.next_pass_number,
        updatedAt: inserted.updated_at,
      });
      return;
    }

    // PUT update
    const { data: row, error: fetchErr } = await supabase
      .from("hackathons")
      .select("slug, admin_key_hash, config, next_pass_number, updated_at")
      .eq("slug", slug)
      .maybeSingle<HackathonRow>();

    if (fetchErr) {
      sendJson(res, 500, { error: fetchErr.message });
      return;
    }
    if (!row) {
      sendJson(res, 404, { error: `Hackathon "${slug}" was not found.` });
      return;
    }
    if (!verifyAdminPin(adminPin, row.admin_key_hash)) {
      sendJson(res, 401, {
        error: "Incorrect Organizer Edit PIN for this hackathon slug.",
      });
      return;
    }

    const { data: updated, error: updateErr } = await supabase
      .from("hackathons")
      .update({
        config: cfgObj,
        updated_at: new Date().toISOString(),
      })
      .eq("slug", slug)
      .select("slug, config, next_pass_number, updated_at")
      .single();

    if (updateErr) {
      sendJson(res, 500, { error: updateErr.message });
      return;
    }

    sendJson(res, 200, {
      slug: updated.slug,
      config: updated.config,
      nextPassNumber: updated.next_pass_number,
      updatedAt: updated.updated_at,
    });
    return;
  }

  sendJson(res, 405, { error: "Method not allowed" });
}
