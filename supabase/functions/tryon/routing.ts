// Which method a garment gets. Defaults come from the phase 2 benchmark (branch bench-phase2, bench/phase2/results/metrics.json).
// Override without a deploy: app_config "routes", for example {"women":{"mode":"extend_edit","lora":null}}
export type Piece = { id: string; g?: string | null; type?: string | null; tryon?: boolean | null };
export type Route = { mode: string; lora: string | null; headwear: boolean };
export const MODES = ["tryon", "edit", "extend_tryon", "extend_edit"];

const DEFAULTS: Record<string, Omit<Route, "headwear">> = {
  // sarees, lehengas, gowns, kurtis: Qwen-Image-Edit-2511 + our LoRA is closest to the garment (colour, pattern)
  women: { mode: "extend_edit", lora: "aarani_pilot1" },
  // half-length garment photos (products.tryon = false): the LoRA never saw any, so the plain editor completes them
  women_half: { mode: "extend_edit", lora: null },
  // menswear: FASHN VTON 1.5 keeps face and body best; the editor invented stoles
  men: { mode: "extend_tryon", lora: null },
};

export function pickRoute(p: Piece, override?: string): Route {
  const men = p.g ? p.g === "m" : /^m-/.test(p.id);
  const name = men ? "men" : p.tryon === false ? "women_half" : "women";
  let r = { ...DEFAULTS[name] };
  try { r = { ...r, ...(JSON.parse(override || "{}")[name] || {}) }; } catch { /* a typo in the setting must not stop the shop */ }
  if (!MODES.includes(r.mode)) r.mode = DEFAULTS[name].mode;
  if (r.lora && !/^[a-z0-9_-]{1,40}$/.test(r.lora)) r.lora = null;
  return { ...r, headwear: (p.type || "") === "sherwani" || /^m-sherwani/.test(p.id) };
}
