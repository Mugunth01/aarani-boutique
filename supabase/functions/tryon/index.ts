// AI virtual try-on for Aarani.
// POST multipart {person: image file, garment_url, product_id, description, category, backdrop}
//   or JSON {person_url, garment_url, product_id, description, category, backdrop}  -> {id}
// GET ?id=<job id> -> {status, result_url, error}
// POST ?register=1 {key, modal_url} -> saves the Modal URL (used by .github/workflows/deploy-ai.yml)
// GET ?warm=1 -> wakes the Modal GPU so the next try-on is fast
// Providers, in order:
//   0. the Modal H100 app (app_config.lab_url): edit style for women's wear, FASHN VTON v1.5 for menswear (see pickMode)
//   1. FASHN VTON v1.5 on our own Modal L4 GPU, when app_config has modal_url + modal_key (Apache-2.0, full outfits)
//   2. fal.ai Kling Kolors try-on when FAL_KEY is set
//   3. the free IDM-VTON Hugging Face Space (daily GPU quota) - also the backup if Modal is unreachable
// app_config: steps (AI steps, fewer = faster), backdrop (studio | original)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { Client } from "npm:@gradio/client@1.8.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const ALLOWED_HOSTS = ["images.unsplash.com", "plus.unsplash.com", "mugunth01.github.io", new URL(SB_URL).host];
const MAX_BYTES = 8 * 1024 * 1024;
const PER_HOUR = 20;
const METHOD_SINCE = "2026-12-13T11:30:00Z";   // cached looks made before the current methods are not reused

const CATS = ["tops", "bottoms", "one-pieces"];
let cfg: { at: number; v: Record<string, string> } = { at: 0, v: {} };
async function config() {
  if (Date.now() - cfg.at < 60000) return cfg.v;
  const { data } = await sb.from("app_config").select("key,value");
  cfg = { at: Date.now(), v: Object.fromEntries((data || []).map((r: any) => [r.key, r.value])) };
  return cfg.v;
}
function b64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function viaModal(url: string, key: string, person: Blob, garmentUrl: string, category: string, steps: number, backdrop: string): Promise<{ bytes: Uint8Array; gpu: number }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 140000);
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/tryon`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, person_b64: b64(new Uint8Array(await person.arrayBuffer())), garment_url: garmentUrl, category, steps, backdrop }),
      signal: ctl.signal,
    });
    if (!r.ok) throw new Error(`modal ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return { bytes: new Uint8Array(await r.arrayBuffer()), gpu: Number(r.headers.get("x-seconds")) || 0 };
  } finally { clearTimeout(timer); }
}

// The H100 app (modal/fashn_lab.py). Method chosen from the side-by-side tests (bench/cases.json, rounds 1-4, December 2026):
//   women's ethnic wear (w-*)  -> "extend_edit"  Qwen-Image-Edit-2511: keeps pallu motifs and dupattas, completes half-length
//                                                 catalogue photos, puts back the shopper's own face and background
//   menswear (m-*)             -> "extend_tryon" FASHN VTON v1.5: most faithful to the shopper's body; edit style invented stoles
// "extend_*" first completes a half photo to full length (estimated body) and leaves a full-length photo as it is.
// The "catalogue" method (shopper's face on the boutique photo) did not keep the shopper's identity well enough, so it is lab-only.
// The older L4 app stays as the fallback.
function pickMode(_style: string, productId: string) {
  return /^w-/.test(productId) ? "extend_edit" : "extend_tryon";
}
// Aarani's own fine-tuned LoRA (modal/train_lora.py, pilot 1: 78 reverse pairs, 1,500 steps). Round 5 on held-out garments:
// better blouses, dupattas and embroidery on full-length catalogue photos; worse on half-length ones, which stay on the base model.
const OWN_LORA = "aarani_pilot1";
async function pickLora(mode: string, productId: string) {
  if (mode !== "extend_edit") return null;
  const { data } = await sb.from("products").select("tryon").eq("id", productId).maybeSingle();
  return data && data.tryon === false ? null : OWN_LORA;   // tryon=false marks the half-length catalogue photos
}
async function viaLab(url: string, key: string, person: Blob, garmentUrl: string, category: string, headwear: boolean, mode = "tryon", lora: string | null = null): Promise<{ bytes: Uint8Array; gpu: number }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 170000);
  try {
    const g = await fetch(garmentUrl, { signal: ctl.signal });
    if (!g.ok) throw new Error(`garment ${g.status}`);
    const r = await fetch(`${url.replace(/\/$/, "")}/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, person_b64: b64(new Uint8Array(await person.arrayBuffer())), garment_b64: b64(new Uint8Array(await g.arrayBuffer())),
        category, garment_photo_type: "model", steps: 30, guidance: 1.5, skip_cfg: 3, samples: 1, seed: Math.floor(Math.random() * 1e6),
        segmentation_free: true, accessory: headwear && mode.endsWith("tryon"), mode, lora }),
      signal: ctl.signal,
    });
    if (!r.ok) throw new Error(`modal ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    const bin = atob(j.images[0]);
    return { bytes: Uint8Array.from(bin, (ch) => ch.charCodeAt(0)), gpu: Number(j.seconds) || 0 };
  } finally { clearTimeout(timer); }
}

async function sha(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s + "aarani"));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
function allowedUrl(u: string) {
  try { const x = new URL(u); return x.protocol === "https:" && ALLOWED_HOSTS.includes(x.host); } catch { return false; }
}

async function viaFal(key: string, personUrl: string, garmentUrl: string): Promise<Uint8Array> {
  const model = "fal-ai/kling/v1-5/kolors-virtual-try-on";
  const h = { Authorization: `Key ${key}`, "Content-Type": "application/json" };
  const q = await fetch(`https://queue.fal.run/${model}`, { method: "POST", headers: h, body: JSON.stringify({ human_image_url: personUrl, garment_image_url: garmentUrl }) });
  if (!q.ok) throw new Error(`fal queue ${q.status}: ${(await q.text()).slice(0, 200)}`);
  const { status_url, response_url } = await q.json();
  const t0 = Date.now();
  while (Date.now() - t0 < 130000) {
    await new Promise((r) => setTimeout(r, 2500));
    const s = await (await fetch(status_url, { headers: h })).json();
    if (s.status === "COMPLETED") break;
    if (s.status === "FAILED" || s.status === "ERROR") throw new Error("The AI service could not process these photos.");
  }
  const r = await (await fetch(response_url, { headers: h })).json();
  const url = r?.image?.url || r?.images?.[0]?.url;
  if (!url) throw new Error("The AI service returned no image.");
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}

async function viaHF(person: Blob, garmentUrl: string, desc: string): Promise<Uint8Array> {
  const token = Deno.env.get("HF_TOKEN") || undefined;
  const space = Deno.env.get("HF_SPACE") || "yisol/IDM-VTON";
  const app = await Client.connect(space, token ? { hf_token: token as `hf_${string}` } : {});
  const garment = await (await fetch(garmentUrl)).blob();
  const res: any = await app.predict("/tryon", {
    dict: { background: person, layers: [], composite: null },
    garm_img: garment,
    garment_des: desc || "outfit",
    is_checked: true,
    is_checked_crop: true,
    denoise_steps: 30,
    seed: 42,
  });
  const out = res?.data?.[0];
  const url = typeof out === "string" ? out : out?.url;
  if (!url) throw new Error("The AI model returned no image.");
  const r = await fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
  if (!r.ok) throw new Error(`Could not fetch the result (${r.status}).`);
  return new Uint8Array(await r.arrayBuffer());
}

function friendly(e: unknown) {
  const m = String((e as any)?.message || (e as any)?.title || JSON.stringify(e) || "");
  if (/quota|exceeded|ZeroGPU|429/i.test(m)) return "The free AI model has used up its GPU time for now. Please try again later, or the boutique can switch on the paid AI service.";
  if (/^modal|abort/i.test(m)) return "The fitting-room AI is starting up. Please try again in a minute.";
  if (/queue|busy|timeout|timed out/i.test(m)) return "The AI model is busy. Please try again in a minute.";
  return m.slice(0, 240) || "Try-on failed.";
}

async function run(id: string, person: Blob, inputPath: string, garmentUrl: string, desc: string, category: string, backdrop: string, headwear = false, mode = "tryon", productId = "") {
  const started = Date.now();
  let gpu: number | null = null;
  const fal = Deno.env.get("FAL_KEY");
  const c = await config();
  const lab = c.lab_url && c.modal_key;
  const modal = c.modal_url && c.modal_key;
  let provider = lab ? "modal-h100" : modal ? "modal-fashn" : fal ? "fal-kolors" : "hf-idm-vton";
  let mime = "image/png";
  await sb.from("tryon_jobs").update({ status: "processing", provider }).eq("id", id);
  try {
    let bytes: Uint8Array | null = null;
    if (lab) {
      try {
        const m = await viaLab(c.lab_url, c.modal_key, person, garmentUrl, category, headwear, mode, await pickLora(mode, productId));
        bytes = m.bytes; gpu = m.gpu; mime = "image/jpeg";
      } catch (e) {
        console.error("h100 failed", id, e);
        provider = "modal-fashn";
        await sb.from("tryon_jobs").update({ provider }).eq("id", id);
      }
    }
    if (!bytes && modal) {
      const t0 = Date.now();
      try {
        const m = await viaModal(c.modal_url, c.modal_key, person, garmentUrl, category, Number(c.steps) || 30, backdrop || c.backdrop || "studio");
        bytes = m.bytes; gpu = m.gpu;
      } catch (e) {
        console.error("modal failed", id, e);
        // fall back to the free model only if Modal failed fast (otherwise there is no time left)
        if (Date.now() - t0 > 30000) throw e;
        provider = "hf-idm-vton";
        await sb.from("tryon_jobs").update({ provider }).eq("id", id);
      }
    }
    if (bytes) { /* done by Modal */ }
    else if (fal) {
      const { data, error } = await sb.storage.from("tryon-input").createSignedUrl(inputPath, 600);
      if (error) throw error;
      bytes = await viaFal(fal, data.signedUrl, garmentUrl);
    } else {
      bytes = await viaHF(person, garmentUrl, desc);
    }
    const outPath = `${id}.${mime === "image/jpeg" ? "jpg" : "png"}`;
    const up = await sb.storage.from("tryon-output").upload(outPath, bytes, { contentType: mime, upsert: true });
    if (up.error) throw up.error;
    const { data } = sb.storage.from("tryon-output").getPublicUrl(outPath);
    await sb.from("tryon_jobs").update({ status: "done", result_url: data.publicUrl, gpu_seconds: gpu, total_seconds: (Date.now() - started) / 1000 }).eq("id", id);
  } catch (e) {
    console.error("tryon failed", id, e);
    await sb.from("tryon_jobs").update({ status: "failed", error: friendly(e) }).eq("id", id);
  } finally {
    // the shopper's photo is deleted as soon as the try-on finishes
    await sb.storage.from("tryon-input").remove([inputPath]);
    await sb.from("tryon_jobs").update({ person_path: null }).eq("id", id);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method === "GET") {
      const id = new URL(req.url).searchParams.get("id") || "";
      if (new URL(req.url).searchParams.get("warm")) {
        const c = await config();
        const w = c.lab_url || c.modal_url;
        if (w) EdgeRuntime.waitUntil(fetch(`${w.replace(/\/$/, "")}/warm${c.lab_url ? "?accessory=1" : ""}`).then((r) => r.text()).catch(() => {}));
        return json({ ok: true, provider: c.lab_url ? "modal-h100" : c.modal_url ? "modal-fashn" : "free" });
      }
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Missing id" }, 400);
      const { data } = await sb.from("tryon_jobs").select("id,status,result_url,error,provider").eq("id", id).maybeSingle();
      return data ? json(data) : json({ error: "Not found" }, 404);
    }
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    // called by the GitHub deploy workflow: saves the new Modal URL (authenticated with the shared TRYON_KEY)
    if (new URL(req.url).searchParams.get("register")) {
      const b = await req.json().catch(() => ({}));
      cfg.at = 0;
      const c = await config();
      const u = String(b.modal_url || "");
      if (!c.modal_key || b.key !== c.modal_key) return json({ error: "bad key" }, 401);
      if (!/^https:\/\/[a-z0-9.-]+\.modal\.run\/?$/.test(u)) return json({ error: "bad url" }, 400);
      await sb.from("app_config").upsert({ key: "modal_url", value: u.replace(/\/$/, ""), updated_at: new Date().toISOString() });
      cfg.at = 0;
      return json({ ok: true });
    }

    let person: Blob | null = null, garmentUrl = "", productId = "", desc = "", category = "", backdrop = "", style = "", personRef: string | null = null;
    if ((req.headers.get("content-type") || "").includes("application/json")) {
      const b = await req.json();
      garmentUrl = String(b.garment_url || ""); productId = String(b.product_id || ""); desc = String(b.description || ""); category = String(b.category || ""); backdrop = String(b.backdrop || ""); style = String(b.style || "");
      const pu = String(b.person_url || "");
      if (!allowedUrl(pu)) return json({ error: "Person image host not allowed." }, 400);
      personRef = pu;
      if (personRef) {
        const { data: hit } = await sb.from("tryon_jobs").select("id,result_url").eq("person_ref", personRef).eq("garment_url", garmentUrl).eq("status", "done").gte("created_at", METHOD_SINCE).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (hit) return json({ id: hit.id, status: "done", result_url: hit.result_url, cached: true });
      }
      const r = await fetch(pu);
      if (!r.ok) return json({ error: "Could not load the person photo." }, 400);
      person = await r.blob();
      if (!/^image\//.test(person.type)) person = new Blob([await person.arrayBuffer()], { type: "image/jpeg" });
    } else {
      const form = await req.formData();
      const f = form.get("person");
      garmentUrl = String(form.get("garment_url") || ""); productId = String(form.get("product_id") || ""); desc = String(form.get("description") || ""); category = String(form.get("category") || ""); backdrop = String(form.get("backdrop") || ""); style = String(form.get("style") || "");
      if (!(f instanceof File) || !/^image\/(jpeg|png|webp)$/.test(f.type)) return json({ error: "Please upload a JPG, PNG or WebP photo." }, 400);
      person = f;
    }
    productId = productId.slice(0, 40); desc = desc.slice(0, 120); if (!CATS.includes(category)) category = "one-pieces"; if (!["studio", "original"].includes(backdrop)) backdrop = "";
    if (person.size > MAX_BYTES) return json({ error: "Photo is larger than 8 MB." }, 400);
    if (!allowedUrl(garmentUrl)) return json({ error: "Garment image host not allowed." }, 400);

    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    const ipHash = await sha(ip);
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await sb.from("tryon_jobs").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since);
    if ((count ?? 0) >= PER_HOUR) return json({ error: "You have reached the try-on limit for this hour. Please try again later." }, 429);

    const { data: job, error } = await sb.from("tryon_jobs").insert({ product_id: productId || "unknown", garment_url: garmentUrl, ip_hash: ipHash, status: "queued", person_ref: personRef }).select("id").single();
    if (error) throw error;
    const type = person.type || "image/jpeg";
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    const inputPath = `${job.id}.${ext}`;
    const up = await sb.storage.from("tryon-input").upload(inputPath, person, { contentType: ext === "jpg" ? "image/jpeg" : type });
    if (up.error) throw up.error;
    await sb.from("tryon_jobs").update({ person_path: inputPath }).eq("id", job.id);
    // sherwanis are photographed with a safa: add it in a second pass so the look is complete
    EdgeRuntime.waitUntil(run(job.id, person, inputPath, garmentUrl, desc, category, backdrop, /^m-sherwani/.test(productId), pickMode(style, productId), productId));
    return json({ id: job.id, status: "queued" }, 202);
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
