// AI virtual try-on for the shop. Runs only on our own GPUs (providers.ts); there is no outside AI service.
// POST multipart {person: image file, garment_url, product_id, category}
//   or JSON {person_url (a sample model on our site), garment_url, product_id, category}  -> {id}
// GET ?id=<job id>  -> {status, result_url, error}     result_url is private and expires after 15 minutes
// GET ?warm=1       -> wakes the GPU (at most once a minute and app_config warm_cap times a day)
// GET ?purge=1      -> deletes results past their date (also runs by itself and every hour)
// POST ?register=1 {key, modal_url} -> saves the L4 app's address (used by .github/workflows/deploy-ai.yml)
//
// Privacy: a shopper's photo is held in memory for the GPU call only and is never written to storage or the database.
// Results of uploaded photos sit in a private bucket and are deleted after app_config keep_hours (24). Nothing is used for training.
// app_config: providers, routes, per_hour (20), daily_cap (80), max_busy (3), warm_cap (40), auto_warm (on|off), keep_hours, gpu_workspace
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { type Cfg, chosen, explain, isOwnGpu, makeLook } from "./providers.ts";
import { pickRoute } from "./routing.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const SB_URL = Deno.env.get("SUPABASE_URL")!, SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const sb = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });
const BUCKET = "tryon-output";
const GARMENT_HOSTS = ["images.unsplash.com", "plus.unsplash.com", "mugunth01.github.io", new URL(SB_URL).host];
const SAMPLE_PEOPLE = /^https:\/\/mugunth01\.github\.io\/aarani-boutique\/assets\/gen\/model-[a-z0-9]+\.(webp|jpg)(\?.*)?$/;
const MAX_BYTES = 8 * 1024 * 1024, LINK_SECONDS = 900;
const BUDGET_MS = 128_000;                              // the function itself is stopped at 150 s on the free plan
const METHOD_SINCE = "2026-12-22T20:00:00Z";            // sample looks made before the current methods are not reused
const CATS = ["tops", "bottoms", "one-pieces"];

let cfg: { at: number; v: Cfg } = { at: 0, v: {} };
async function config() {
  if (Date.now() - cfg.at < 60000) return cfg.v;
  const { data } = await sb.from("app_config").select("key,value");
  cfg = { at: Date.now(), v: Object.fromEntries((data || []).map((r) => [r.key, r.value])) };
  return cfg.v;
}
const num = (c: Cfg, k: string, d: number) => { const n = Number(c[k]); return c[k] !== undefined && c[k] !== "" && Number.isFinite(n) && n >= 0 ? n : d; };
const save = (key: string, value: string) => sb.from("app_config").upsert({ key, value, updated_at: new Date().toISOString() });
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

async function visitor(req: Request) {                  // a keyed hash: the address cannot be worked back from the database
  const ip = req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(SERVICE), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const d = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("visitor:" + ip));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
function sameKey(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function garmentOk(u: string) {
  try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.port && GARMENT_HOSTS.includes(x.hostname); } catch { return false; }
}
function pictureType(b: Uint8Array) {                   // by content, not by the name or type the browser claims
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP") return "image/webp";
  return null;
}
const link = async (path: string) => (await sb.storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS)).data?.signedUrl ?? null;

async function purge() {
  const { data } = await sb.from("tryon_jobs").select("id,result_path").lt("expires_at", new Date().toISOString()).not("result_path", "is", null).limit(100);
  let removed = 0;
  if (data?.length) {
    const { error } = await sb.storage.from(BUCKET).remove(data.map((r) => r.result_path));
    if (!error) { await sb.from("tryon_jobs").update({ result_path: null, result_url: null }).in("id", data.map((r) => r.id)); removed = data.length; }
  }
  // a job whose function was stopped half-way
  await sb.from("tryon_jobs").update({ status: "failed", error: explain(null) }).in("status", ["queued", "processing"]).lt("created_at", ago(240_000));
  return removed;
}

async function run(id: string, person: Uint8Array, sample: boolean, garmentUrl: string, productId: string, category: string) {
  const started = Date.now(), c = await config();
  try {
    const { data: piece } = await sb.from("products").select("id,g,type,tryon").eq("id", productId).maybeSingle();
    const route = pickRoute(piece || { id: productId }, c.routes);
    const m = await makeLook({ person, garmentUrl, category, ...route, seed: Math.floor(Math.random() * 1e6) }, c, BUDGET_MS,
      async (provider) => { await sb.from("tryon_jobs").update({ status: "processing", provider }).eq("id", id); });
    const path = `${id}.${m.mime === "image/jpeg" ? "jpg" : "png"}`;
    const up = await sb.storage.from(BUCKET).upload(path, m.bytes, { contentType: m.mime, upsert: true });
    if (up.error) throw up.error;
    await sb.from("tryon_jobs").update({
      status: "done", result_path: path, checks: { route, gpu: m.checks }, gpu_seconds: m.gpu, total_seconds: (Date.now() - started) / 1000,
      expires_at: sample ? null : new Date(Date.now() + num(c, "keep_hours", 24) * 3600_000).toISOString(),
    }).eq("id", id);
  } catch (e) {
    console.error("tryon failed", id, (e as Error)?.message);
    await sb.from("tryon_jobs").update({ status: "failed", error: explain(e) }).eq("id", id);
  }
}

async function get(url: URL) {
  if (url.searchParams.get("purge")) return json({ ok: true, removed: await purge() });
  if (url.searchParams.get("warm")) {
    const c = await config(), first = chosen(c)[0], day = new Date().toISOString().slice(0, 10);
    const [last, d, n] = (c.warm_log || "0|x|0").split("|"), count = d === day ? Number(n) || 0 : 0;
    if (!first || c.auto_warm === "off" || Date.now() - Number(last) < 60_000 || count >= num(c, "warm_cap", 40)) return json({ ok: true, woke: false });
    c.warm_log = `${Date.now()}|${day}|${count + 1}`;
    await save("warm_log", c.warm_log);
    EdgeRuntime.waitUntil(fetch(`${first.url}/warm?accessory=1`, { headers: { "X-Tryon-Key": c.modal_key } }).then((r) => r.text()).catch(() => {}));
    return json({ ok: true, woke: true });
  }
  const id = url.searchParams.get("id") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Missing id" }, 400);
  const { data } = await sb.from("tryon_jobs").select("id,status,error,provider,created_at,result_path").eq("id", id).maybeSingle();
  if (!data) return json({ error: "Not found" }, 404);
  const { result_path, created_at, ...job } = data;
  if (["queued", "processing"].includes(job.status) && Date.now() - Date.parse(created_at) > 240_000) return json({ ...job, status: "failed", error: explain(null) });
  if (job.status !== "done") return json(job);
  const result_url = result_path ? await link(result_path) : null;
  return result_url ? json({ ...job, result_url, expires_in: LINK_SECONDS }) : json({ ...job, status: "failed", error: "This look has been deleted. Please try it on again." });
}

async function register(req: Request) {
  const b = await req.json().catch(() => ({}));
  cfg.at = 0;
  const c = await config(), u = String(b.modal_url || "");
  if (!sameKey(String(b.key || ""), c.modal_key || "")) return json({ error: "bad key" }, 401);
  if (!isOwnGpu(u, c)) return json({ error: "not one of our GPU addresses" }, 400);
  await save("modal_url", u.replace(/\/$/, "")); cfg.at = 0;
  return json({ ok: true });
}

async function post(req: Request) {
  if (Number(req.headers.get("content-length") || 0) > MAX_BYTES + 200_000) return json({ error: "Photo is larger than 8 MB." }, 413);
  const isJson = (req.headers.get("content-type") || "").includes("application/json");
  const form = isJson ? null : await req.formData().catch(() => null);
  const body = isJson ? await req.json().catch(() => null) : null;
  if (!form && !body) return json({ error: "Please send a photo." }, 400);
  const field = (k: string, n: number) => String((form ? form.get(k) : body[k]) ?? "").slice(0, n);
  const garmentUrl = field("garment_url", 600), productId = field("product_id", 40), category = CATS.includes(field("category", 20)) ? field("category", 20) : "one-pieces";
  if (!garmentOk(garmentUrl)) return json({ error: "Garment image host not allowed." }, 400);
  const sample = form ? null : field("person_url", 300);
  if (sample !== null && !SAMPLE_PEOPLE.test(sample)) return json({ error: "Person image not allowed." }, 400);
  const file = form?.get("person");
  if (form && !(file instanceof File)) return json({ error: "Please upload a JPG, PNG or WebP photo." }, 400);
  if (file instanceof File && file.size > MAX_BYTES) return json({ error: "Photo is larger than 8 MB." }, 413);

  if (sample) {                                         // the same sample model in the same outfit is not made twice
    const { data: hit } = await sb.from("tryon_jobs").select("id,result_path").eq("person_ref", sample).eq("garment_url", garmentUrl).eq("status", "done")
      .not("result_path", "is", null).gte("created_at", METHOD_SINCE).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const u = hit && await link(hit.result_path);
    if (u) return json({ id: hit.id, status: "done", result_url: u, cached: true });
  }
  const c = await config(), who = await visitor(req);
  if (!chosen(c).length) return json({ error: explain(null) }, 503);
  const jobs = () => sb.from("tryon_jobs").select("id", { count: "exact", head: true });
  const [mine, today, busy] = await Promise.all([
    jobs().eq("ip_hash", who).gte("created_at", ago(3600_000)), jobs().gte("created_at", ago(86400_000)),
    jobs().in("status", ["queued", "processing"]).gte("created_at", ago(180_000))]);
  if ((mine.count ?? 0) >= num(c, "per_hour", 20)) return json({ error: "You have reached the try-on limit for this hour. Please try again later." }, 429);
  if ((today.count ?? 0) >= num(c, "daily_cap", 80)) return json({ error: "The fitting room is full for today. Please try again tomorrow or book a trial with us." }, 429);
  if ((busy.count ?? 0) >= num(c, "max_busy", 3)) return json({ error: "The fitting room is busy. Please try again in a minute." }, 429);

  let person: Uint8Array;
  if (sample) {
    const r = await fetch(sample);
    if (!r.ok) return json({ error: "Could not load the sample model." }, 400);
    person = new Uint8Array(await r.arrayBuffer());
  } else person = new Uint8Array(await (file as File).arrayBuffer());
  if (!pictureType(person)) return json({ error: "Please upload a JPG, PNG or WebP photo." }, 400);

  const { data: job, error } = await sb.from("tryon_jobs").insert({ product_id: productId || "unknown", garment_url: garmentUrl, ip_hash: who, status: "queued", person_ref: sample }).select("id").single();
  if (error) throw error;
  EdgeRuntime.waitUntil(run(job.id, person, !!sample, garmentUrl, productId, category).then(purge));
  return json({ id: job.id, status: "queued" }, 202);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = new URL(req.url);
    if (req.method === "GET") return await get(url);
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    return url.searchParams.get("register") ? await register(req) : await post(req);
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
