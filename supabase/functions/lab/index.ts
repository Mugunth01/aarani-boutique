// Aarani Model lab: admin-only test bench for the try-on model on a Modal H100.
// GET  ?warm=1[&accessory=1]         -> wakes the H100 (and loads the accessories model) {ok, cold_seconds}
// POST {person_b64 | person_url, garment_b64 | garment_url, settings} -> runs a test, stores the photos and results, returns the lab_runs row
// GET  ?list=1                        -> the last tests, with photo links that expire after an hour
// POST ?register=1 {key, lab_url}     -> saves the lab's Modal URL (used by .github/workflows/deploy-lab.yml)
// POST ?private=1 {key}               -> moves lab photos left in the public bucket into the private one (run once)
// Photos and results live in the private bucket "lab-private". app_config lab_cap = tests a day (60).
// Every request except register needs a signed-in admin (app_metadata.role = 'admin').
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { isOwnGpu } from "../tryon/providers.ts";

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
  const { data } = await sb.from("app_config").select("key,value").in("key", ["modal_key", "lab_url", "gpu_workspace", "lab_cap"]);
  return Object.fromEntries((data || []).map((r) => [r.key, r.value])) as Record<string, string>;
}
async function isAdmin(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data } = await sb.auth.getUser(token);
  return data?.user?.app_metadata?.role === "admin";
}
const b64bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const BUCKET = "lab-private", HOUR = 3600;
async function put(path: string, bytes: Uint8Array, type: string) {
  const { error } = await sb.storage.from(BUCKET).upload(path, bytes, { contentType: type, upsert: true });
  if (error) throw new Error(error.message);
  return path;
}
// rows keep plain paths; links are made when an admin looks
async function withLinks(rows: any[]) {
  const paths = [...new Set(rows.flatMap((r) => [r.person_url, r.garment_url, ...(r.results || [])]).filter((p) => p && !/^https?:/.test(p)))];
  const map = new Map<string, string>();
  for (let i = 0; i < paths.length; i += 200) {
    const { data } = await sb.storage.from(BUCKET).createSignedUrls(paths.slice(i, i + 200), HOUR);
    for (const d of data || []) if (d.path && d.signedUrl) map.set(d.path, d.signedUrl);
  }
  const u = (p: string) => /^https?:/.test(p || "") ? p : map.get(p) || "";
  return rows.map((r) => ({ ...r, person_url: u(r.person_url), garment_url: u(r.garment_url), results: (r.results || []).map(u) }));
}
async function makePrivate() {
  const base = `${SB_URL}/storage/v1/object/public/media/`, moved = new Map<string, string>(), failed: string[] = [];
  const { data: rows } = await sb.from("lab_runs").select("id,person_url,garment_url,results");
  const one = async (u: string) => {
    if (!u?.startsWith(base + "lab/")) return u;
    const p = u.slice(base.length);
    if (!moved.has(p)) {
      const { error } = await sb.storage.from("media").move(p, p, { destinationBucket: BUCKET });
      if (error) { failed.push(p); return u; }
      moved.set(p, p);
    }
    return p;
  };
  for (const r of rows || []) {
    const row = { person_url: await one(r.person_url), garment_url: await one(r.garment_url), results: [] as string[] };
    for (const x of r.results || []) row.results.push(await one(x));
    await sb.from("lab_runs").update(row).eq("id", r.id);
  }
  return { rows: rows?.length || 0, moved: moved.size, failed: failed.length };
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
      if (!isOwnGpu(u, c)) return json({ error: "not one of our GPU addresses" }, 400);
      await sb.from("app_config").upsert({ key: "lab_url", value: u.replace(/\/$/, ""), updated_at: new Date().toISOString() });
      return json({ ok: true });
    }
    if (url.searchParams.get("private")) {
      const b = await req.json().catch(() => ({}));
      if (!c.modal_key || b.key !== c.modal_key) return json({ error: "bad key" }, 401);
      return json(await makePrivate());
    }
    if (!(await isAdmin(req))) return json({ error: "Sign in as an admin to use the Model lab." }, 401);
    if (url.searchParams.get("list")) {
      const { data, error } = await sb.from("lab_runs").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw new Error(error.message);
      return json(await withLinks(data || []));
    }
    if (!isOwnGpu(c.lab_url || "", c)) return json({ error: "The lab GPU is not deployed yet." }, 503);

    if (url.searchParams.get("warm")) {
      const t0 = Date.now();
      const r = await fetch(`${c.lab_url}/warm${url.searchParams.get("accessory") ? "?accessory=1" : ""}`, { headers: { "X-Tryon-Key": c.modal_key } });
      const j = await r.json().catch(() => ({}));
      const wall = (Date.now() - t0) / 1000;
      return json({ ok: r.ok, cold_seconds: j.cold_seconds || 0, wall_seconds: wall, cost_usd: +(wall * H100_PER_SEC).toFixed(4) });
    }

    if (req.method !== "POST") return json({ error: "POST only" }, 405);
    const { count } = await sb.from("lab_runs").select("id", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - 86400_000).toISOString());
    const cap = Number(c.lab_cap) || 60;
    if ((count ?? 0) >= cap) return json({ error: `The lab limit of ${cap} tests a day is reached.` }, 429);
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
      lora: /^[a-z0-9_-]{1,40}$/.test(String(s.lora || "")) ? String(s.lora) : null,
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
    const row = { id, person_url, garment_url, settings: { ...settings, accessory_seconds: out.accessory_seconds || 0, accessory_error: out.accessory_error || null, checks: out.checks || null }, results, gpu: out.gpu,
      seconds: out.seconds, cold_seconds: out.cold_seconds || 0,
      cost_usd: +(wall * H100_PER_SEC).toFixed(4) };
    const { data, error } = await sb.from("lab_runs").insert(row).select().single();
    if (error) throw new Error(error.message);
    return json({ ...(await withLinks([data]))[0], wall_seconds: wall });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
