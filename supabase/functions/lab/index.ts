// Aarani Model lab: admin-only test bench for the try-on model on a Modal H100.
// GET  ?warm=1[&accessory=1]         -> wakes the H100 (and loads the accessories model) {ok, cold_seconds}
// POST {person_b64 | person_url, garment_b64 | garment_url, settings} -> runs a test, stores the photos and results, returns the lab_runs row
// POST ?register=1 {key, lab_url}     -> saves the lab's Modal URL (used by .github/workflows/deploy-lab.yml)
// Every request except register needs a signed-in admin (app_metadata.role = 'admin').
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const H100_PER_SEC = 0.001192;      // Modal's H100 rate (USD per second), December 2026
const MAX_B64 = 8 * 1024 * 1024;    // about 6 MB per photo

async function cfg() {
  const { data } = await sb.from("app_config").select("key,value").in("key", ["modal_key", "lab_url"]);
  return Object.fromEntries((data || []).map((r) => [r.key, r.value])) as Record<string, string>;
}
async function isAdmin(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data } = await sb.auth.getUser(token);
  return data?.user?.app_metadata?.role === "admin";
}
const b64bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function put(path: string, bytes: Uint8Array, type: string) {
  const { error } = await sb.storage.from("media").upload(path, bytes, { contentType: type, upsert: true });
  if (error) throw new Error(error.message);
  return `${SB_URL}/storage/v1/object/public/media/${path}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  try {
    const c = await cfg();
    if (url.searchParams.get("register")) {
      const b = await req.json();
      if (!c.modal_key || b.key !== c.modal_key) return json({ error: "bad key" }, 401);
      const u = String(b.lab_url || "");
      if (!/^https:\/\/[a-z0-9.-]+\.modal\.run\/?$/.test(u)) return json({ error: "not a Modal URL" }, 400);
      await sb.from("app_config").upsert({ key: "lab_url", value: u.replace(/\/$/, ""), updated_at: new Date().toISOString() });
      return json({ ok: true });
    }
    if (!(await isAdmin(req))) return json({ error: "Sign in as an admin to use the Model lab." }, 401);
    if (!c.lab_url) return json({ error: "The lab GPU is not deployed yet." }, 503);

    if (url.searchParams.get("warm")) {
      const t0 = Date.now();
      const r = await fetch(`${c.lab_url}/warm${url.searchParams.get("accessory") ? "?accessory=1" : ""}`);
      const j = await r.json().catch(() => ({}));
      const wall = (Date.now() - t0) / 1000;
      return json({ ok: r.ok, cold_seconds: j.cold_seconds || 0, wall_seconds: wall, cost_usd: +(wall * H100_PER_SEC).toFixed(4) });
    }

    if (req.method !== "POST") return json({ error: "POST only" }, 405);
    const b = await req.json();
    // photos come as base64, or as links to the shop's own images (sample models, catalogue)
    const fromUrl = async (u: string) => {
      const h = new URL(u).host;
      if (![new URL(SB_URL).host, "mugunth01.github.io", "images.unsplash.com"].includes(h)) throw new Error("That image host is not allowed.");
      const r = await fetch(u); if (!r.ok) throw new Error(`Could not load ${u}`);
      const buf = new Uint8Array(await r.arrayBuffer()); let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    const p = String(b.person_b64 || (b.person_url ? await fromUrl(b.person_url) : ""));
    const g = String(b.garment_b64 || (b.garment_url ? await fromUrl(b.garment_url) : ""));
    if (!p || !g) return json({ error: "Add a person photo and a garment photo." }, 400);
    if (p.length > MAX_B64 || g.length > MAX_B64) return json({ error: "Photos must be under about 6 MB each." }, 413);
    const s = b.settings || {};
    const MODES = ["tryon", "edit", "catalogue", "extend", "extend_tryon", "extend_edit"];
    const settings = {
      mode: MODES.includes(s.mode) ? s.mode : "tryon",
      category: ["tops", "bottoms", "one-pieces"].includes(s.category) ? s.category : "one-pieces",
      garment_photo_type: s.garment_photo_type === "flat-lay" ? "flat-lay" : "model",
      steps: Math.max(10, Math.min(60, Math.round(+s.steps || 30))),
      guidance: Math.max(1, Math.min(3, +s.guidance || 1.5)),
      seed: Math.round(+s.seed || 42),
      samples: Math.max(1, Math.min(4, Math.round(+s.samples || 1))),
      segmentation_free: s.segmentation_free !== false,
      skip_cfg: Math.max(0, Math.min(15, Math.round(s.skip_cfg ?? 1))),
      accessory: !!s.accessory,
      accessory_prompt: String(s.accessory_prompt || "").slice(0, 400),
    };
    const t0 = Date.now();
    const r = await fetch(`${c.lab_url}/run`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: c.modal_key, person_b64: p, garment_b64: g, ...settings }),
    });
    if (!r.ok) return json({ error: `The GPU answered ${r.status}: ${(await r.text()).slice(0, 200)}` }, 502);
    const out = await r.json();
    const wall = (Date.now() - t0) / 1000;
    const id = crypto.randomUUID(), dir = `lab/${new Date().toISOString().slice(0, 10)}/${id}`;
    const [person_url, garment_url, ...results] = await Promise.all([
      put(`${dir}/person.jpg`, b64bytes(p), "image/jpeg"),
      put(`${dir}/garment.jpg`, b64bytes(g), "image/jpeg"),
      ...out.images.map((im: string, i: number) => put(`${dir}/result-${i + 1}.jpg`, b64bytes(im), "image/jpeg")),
    ]);
    // billed GPU time is roughly the whole round trip to Modal (start-up, model load if cold, the run itself)
    const row = { id, person_url, garment_url, settings: { ...settings, accessory_seconds: out.accessory_seconds || 0, accessory_error: out.accessory_error || null }, results, gpu: out.gpu,
      seconds: out.seconds, cold_seconds: out.cold_seconds || 0,
      cost_usd: +(wall * H100_PER_SEC).toFixed(4) };
    const { data, error } = await sb.from("lab_runs").insert(row).select().single();
    if (error) throw new Error(error.message);
    return json({ ...data, wall_seconds: wall });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
