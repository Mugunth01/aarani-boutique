// Where a try-on is made. Only GPU apps in our own Modal workspace, running weights we host ourselves.
// To add another self-hosted model: write a Provider, add it to PROVIDERS, and name it in app_config "providers".
export type Cfg = Record<string, string>;
export type Order = {
  person: Uint8Array; garmentUrl: string; category: string;
  mode: string; lora: string | null; headwear: boolean; seed: number;
};
export type Made = { bytes: Uint8Array; mime: string; gpu: number; checks: unknown };
export type Kind = "offline" | "credit" | "timeout" | "photo";
export class TryOnError extends Error {
  constructor(public kind: Kind, detail: string) { super(detail); }
}
export interface Provider {
  name: string;
  url(c: Cfg): string | undefined;
  make(o: Order, url: string, key: string, signal: AbortSignal): Promise<Made>;
}

export const DEFAULT_PROVIDERS = "modal-h100";
const WORKSPACE = "mugunth2102";

// A shopper's photo may only be sent to an address that belongs to our own workspace.
export function isOwnGpu(url: string, c: Cfg = {}) {
  const ws = (c.gpu_workspace || WORKSPACE).replace(/[^a-z0-9-]/g, "");
  return new RegExp(`^https://${ws}--[a-z0-9-]+(\\.[a-z0-9-]+)?\\.modal\\.run/?$`).test(url);
}

export function b64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const post = (url: string, body: unknown, signal: AbortSignal) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });

async function refuse(r: Response): Promise<never> {
  const t = (await r.text().catch(() => "")).slice(0, 200);
  if (r.status === 400 && /read images|photo/i.test(t)) throw new TryOnError("photo", t);
  if (r.status === 402 || /spend(ing)? limit|billing|budget/i.test(t)) throw new TryOnError("credit", `${r.status} ${t}`);
  throw new TryOnError("offline", `${r.status} ${t}`);
}

// H100: Qwen-Image-Edit-2511 (with or without our own LoRA) and FASHN VTON v1.5 - modal/fashn_lab.py
const h100: Provider = {
  name: "modal-h100",
  url: (c) => c.lab_url,
  async make(o, url, key, signal) {
    const g = await fetch(o.garmentUrl, { signal });
    if (!g.ok) throw new TryOnError("offline", `garment photo ${g.status}`);
    const r = await post(`${url}/run`, {
      key, person_b64: b64(o.person), garment_b64: b64(new Uint8Array(await g.arrayBuffer())), category: o.category, mode: o.mode, lora: o.lora,
      garment_photo_type: "model", steps: 30, guidance: 1.5, skip_cfg: 3, samples: 1, seed: o.seed, segmentation_free: true,
      accessory: o.headwear && o.mode.endsWith("tryon"),
    }, signal);
    if (!r.ok) await refuse(r);
    const j = await r.json();
    return { bytes: Uint8Array.from(atob(j.images[0]), (ch) => ch.charCodeAt(0)), mime: "image/jpeg", gpu: Number(j.seconds) || 0, checks: j.checks ?? null };
  },
};

// L4: FASHN VTON v1.5 only, cheaper and simpler - modal/fashn_tryon.py. Off unless named in app_config "providers".
const l4: Provider = {
  name: "modal-l4",
  url: (c) => c.modal_url,
  async make(o, url, key, signal) {
    const r = await post(`${url}/tryon`, { key, person_b64: b64(o.person), garment_url: o.garmentUrl, category: o.category }, signal);
    if (!r.ok) await refuse(r);
    return { bytes: new Uint8Array(await r.arrayBuffer()), mime: "image/png", gpu: Number(r.headers.get("x-seconds")) || 0, checks: null };
  },
};
export const PROVIDERS: Record<string, Provider> = { [h100.name]: h100, [l4.name]: l4 };

export function chosen(c: Cfg): { p: Provider; url: string }[] {
  return (c.providers || DEFAULT_PROVIDERS).split(",").map((n) => PROVIDERS[n.trim()]).filter(Boolean)
    .map((p) => ({ p, url: (p.url(c) || "").replace(/\/$/, "") })).filter((x) => isOwnGpu(x.url, c));
}

// Tries our GPUs in order, inside one time budget. There is no outside service behind them.
export async function makeLook(o: Order, c: Cfg, budgetMs: number, note: (provider: string) => Promise<unknown> = async () => {}): Promise<Made & { provider: string }> {
  const list = chosen(c), end = Date.now() + budgetMs;
  if (!list.length || !c.modal_key) throw new TryOnError("offline", "no GPU of ours is configured");
  let last: TryOnError | null = null;
  for (const { p, url } of list) {
    const left = end - Date.now();
    if (last && left < 45_000) break;                 // not enough time for a second start
    await note(p.name);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), left);
    try {
      return { ...(await p.make(o, url, c.modal_key, ctl.signal)), provider: p.name };
    } catch (e) {
      last = e instanceof TryOnError ? e : new TryOnError(ctl.signal.aborted ? "timeout" : "offline", String((e as Error)?.message || e));
      console.error("provider failed", p.name, last.kind, last.message);
      if (last.kind === "photo") break;                // another GPU cannot read it either
    } finally { clearTimeout(timer); }
  }
  throw last!;
}

const KEPT = "Your photo was not sent to any other service, and we have not kept it.";
export function explain(e: unknown) {
  const kind = e instanceof TryOnError ? e.kind : "offline";
  if (kind === "photo") return "We could not read that photo. Please try another JPG, PNG or WebP photo.";
  if (kind === "timeout") return `The fitting room took too long to start, so no picture was made. ${KEPT} Please try again in a minute.`;
  if (kind === "credit") return `The AI fitting room is closed for now, so no picture was made. ${KEPT} Please book a trial with us instead, or try again later.`;
  return `The AI fitting room is offline right now, so no picture was made. ${KEPT} Please try again later or book a trial with us.`;
}
