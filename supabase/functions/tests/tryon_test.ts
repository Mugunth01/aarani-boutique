// deno test --allow-env --allow-net=none supabase/functions/tests/   (everything outside is faked)
import { chosen, explain, isOwnGpu, makeLook, TryOnError } from "../tryon/providers.ts";
import { pickRoute } from "../tryon/routing.ts";
const eq = (a: unknown, b: unknown, m = "") => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
const LAB = "https://mugunth2102--aarani-lab-lab-web.us-east.modal.run", L4 = "https://mugunth2102--aarani-tryon-tryon-web.us-east.modal.run";
const cfg = { lab_url: LAB, modal_url: L4, modal_key: "k" };
const order = { person: new Uint8Array([1, 2, 3]), garmentUrl: "https://mugunth01.github.io/g.webp", category: "one-pieces", mode: "extend_edit", lora: "aarani_pilot1", headwear: false, seed: 1 };
function fake(answer: (url: string, body: any) => Response | Promise<Response>) {
  const seen: { url: string; body: any }[] = [];
  globalThis.fetch = (async (u: any, i: any) => { const url = String(u); if (url.endsWith("g.webp")) return new Response("garment"); const body = i?.body ? JSON.parse(i.body) : null; seen.push({ url, body }); return await answer(url, body); }) as typeof fetch;
  return seen;
}
const ok = () => Response.json({ images: [btoa("look")], seconds: 7, checks: [{ ok: true }] });
const fails = async (c: Record<string, string> = cfg, ms = 60_000) => { try { await makeLook(order, c, ms); } catch (e) { return e as TryOnError; } throw new Error("should have failed"); };

Deno.test("photos go only to our own GPU addresses", () => {
  eq(isOwnGpu(LAB), true); eq(isOwnGpu(L4 + "/"), true);
  for (const u of ["https://queue.fal.run/x", "https://yisol-idm-vton.hf.space", "https://other--aarani-lab-lab-web.us-east.modal.run", LAB + ".evil.com", LAB.replace("https", "http"), "https://evil.com/?" + LAB, "https://mugunth2102--x.modal.run@evil.com/", ""]) eq(isOwnGpu(u), false, u);
  eq(chosen({ ...cfg, lab_url: "https://evil.com" }).length, 0); eq(chosen({ ...cfg, providers: "fal,hf,modal-h100" }).map((x) => x.p.name), ["modal-h100"]);
});
Deno.test("a look is made on the H100 with the route's settings", async () => {
  const seen = fake(ok); const m = await makeLook(order, cfg, 60_000);
  eq([m.provider, m.gpu, new TextDecoder().decode(m.bytes)], ["modal-h100", 7, "look"]); eq([seen.length, seen[0].url, seen[0].body.mode, seen[0].body.lora], [1, LAB + "/run", "extend_edit", "aarani_pilot1"]);
});
Deno.test("when our GPU is down nothing is sent anywhere else", async () => {
  const seen = fake(() => new Response("app stopped", { status: 503 })); const e = await fails();
  eq([e.kind, seen.map((s) => new URL(s.url).host)], ["offline", [new URL(LAB).host]]);
  eq(/not sent to any other service/.test(explain(e)), true);
});
Deno.test("a second GPU of ours is used only when it is switched on", async () => {
  const seen = fake((u) => u.startsWith(LAB) ? new Response("x", { status: 503 }) : new Response("png", { headers: { "x-seconds": "9" } }));
  const m = await makeLook(order, { ...cfg, providers: "modal-h100,modal-l4" }, 120_000); eq([m.provider, m.gpu, seen.length], ["modal-l4", 9, 2]);
});
Deno.test("credit, unreadable photo and slow start are told apart", async () => {
  fake(() => new Response("workspace spend limit reached", { status: 429 })); eq((await fails()).kind, "credit");
  const seen = fake(() => new Response('{"detail":"could not read images: bad"}', { status: 400 })); eq((await fails({ ...cfg, providers: "modal-h100,modal-l4" }, 120_000)).kind, "photo"); eq(seen.length, 1);
  globalThis.fetch = ((u: any, i: any) => String(u).endsWith("g.webp") ? Promise.resolve(new Response("g")) : new Promise((_, no) => i.signal.addEventListener("abort", () => no(new Error("aborted"))))) as typeof fetch;
  eq((await fails(cfg, 200)).kind, "timeout");
});
Deno.test("routing", () => {
  eq(pickRoute({ id: "w-saree-temple", g: "w", type: "saree", tryon: true }), { mode: "extend_edit", lora: "aarani_pilot1", headwear: false });
  eq(pickRoute({ id: "w-saree-coral", g: "w", type: "saree", tryon: false }).lora, null);
  eq(pickRoute({ id: "m-sherwani-ivory", g: "m", type: "sherwani" }), { mode: "extend_tryon", lora: null, headwear: true });
  eq(pickRoute({ id: "added-later", g: "m", type: "kurta" }).mode, "extend_tryon"); eq(pickRoute({ id: "m-suit-tux" }).mode, "extend_tryon");
  eq(pickRoute({ id: "w-x", g: "w" }, '{"women":{"lora":null}}').lora, null); eq(pickRoute({ id: "w-x", g: "w" }, "not json").lora, "aarani_pilot1"); eq(pickRoute({ id: "w-x", g: "w" }, '{"women":{"lora":"../x","mode":"zzz"}}'), { mode: "extend_edit", lora: null, headwear: false });
});
