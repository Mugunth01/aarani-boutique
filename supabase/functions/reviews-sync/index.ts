// Pulls the shop's latest Google reviews (Places API, New) into public.reviews.
// Admin only: the caller's JWT must carry app_metadata.role = 'admin'.
// The Places key and place id live in app_config (set from the admin panel).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, service, { auth: { persistSession: false } });

  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await db.auth.getUser(token);
  if (u?.user?.app_metadata?.role !== "admin") return json({ error: "Sign in as an admin to sync reviews." }, 401);

  const { data: cfg } = await db.from("app_config").select("key,value").in("key", ["google_places_key", "google_place_id"]);
  const key = cfg?.find((r) => r.key === "google_places_key")?.value, place = cfg?.find((r) => r.key === "google_place_id")?.value;
  if (!key || !place) return json({ configured: false, message: "Add a Google Places API key and place ID in Settings to sync live reviews." });
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(place)) return json({ error: "That place ID does not look right." }, 400);

  const r = await fetch(`https://places.googleapis.com/v1/places/${place}?languageCode=en`, {
    headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "displayName,rating,userRatingCount,googleMapsUri,reviews" },
  });
  if (!r.ok) return json({ error: `Google answered ${r.status}. Check the API key and place ID.` }, 502);
  const p = await r.json();
  const rows = (p.reviews || []).map((v: any) => ({
    external_id: String(v.name).slice(0, 300),
    author: String(v.authorAttribution?.displayName || "Google user").slice(0, 60),
    avatar: v.authorAttribution?.photoUri || null,
    rating: Math.min(5, Math.max(1, Math.round(v.rating || 5))),
    body: String(v.text?.text || v.originalText?.text || "(no text)").slice(0, 800),
    source: "google", approved: true,
    created_at: v.publishTime || new Date().toISOString(),
  }));
  if (rows.length) {
    const { error } = await db.from("reviews").upsert(rows, { onConflict: "external_id" });
    if (error) return json({ error: error.message }, 500);
  }
  await db.from("settings").upsert({ key: "google", value: { rating: p.rating ?? null, count: p.userRatingCount ?? null, url: p.googleMapsUri ?? null, last_sync: new Date().toISOString() } });
  return json({ configured: true, imported: rows.length, rating: p.rating, count: p.userRatingCount });
});
