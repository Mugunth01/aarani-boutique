# Aarani Boutique

Live: https://mugunth01.github.io/aarani-boutique/

A demo storefront for a Chennai boutique: a cinematic runway hero (wedding, casual and party scenes with walking clips),
an AI Try-On Studio that dresses a shopper's own photo, editorial collections, quick view, shop filters, bag and wishlist.

## Imagery
All model, runway, dressing-room and editorial images are AI-generated with **Qwen-Image** (Apache-2.0) and the runway
clips with **Wan 2.2 TI2V-5B** (Apache-2.0), both on a Modal GPU from GitHub Actions:
Actions -> *Generate site imagery (Modal)* -> Run workflow (`gen_images.py` or `gen_videos.py`, optional names and seed).
Prompts live in `modal/assets.json`; output lands in `assets/gen/`.

## AI try-on (self-hosted only)

`supabase/functions/tryon` sends a shopper's photo only to our own GPU apps on Modal, running weights we host ourselves. There is no
outside AI service and no fallback: if our GPU is down, the shopper is told so.

| File | What it does |
|---|---|
| `supabase/functions/tryon/providers.ts` | Which GPU apps may be used, in which order (`app_config.providers`), and what the shopper is told on failure |
| `supabase/functions/tryon/routing.ts` | Which method each garment gets (`app_config.routes` overrides it without a deploy) |
| `modal/fashn_lab.py` | H100 app: Qwen-Image-Edit-2511, our LoRA, FASHN VTON v1.5 |
| `modal/fashn_tryon.py` | L4 app: FASHN VTON v1.5 only. Off unless `app_config.providers` is `modal-h100,modal-l4` |
| `modal/tryon_quality.py` | Face and background repair, mirror check, training-pair filter, manifest rules (tests: `python bench/test_quality.py`) |
| `modal/train_lora.py` | Training, gated by `bench/datasets/registry.json` |
| `research/fashn_lora/` | Proof on the real weights that FASHN VTON 1.5 can take a LoRA (not used by the shop) |
| `bench/metrics.py` | Measured quality on a CPU. Data and results: branch `bench-phase2`, `bench/phase2/` |

Privacy: the uploaded photo is held in memory for the GPU call and never stored. Results are in a private bucket behind 15-minute
links and are deleted after 24 hours. Limits: `per_hour`, `daily_cap`, `max_busy`, `warm_cap`, `keep_hours` in `app_config`.

Before a paying launch: the human parser (`fashn-human-parser`) carries NVIDIA's SegFormer licence, research and evaluation only, and must be replaced.

Every workflow that uses the GPU (lab bench, shop check, training) is started by hand. Secrets needed in GitHub Actions:
`MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`, `TRYON_KEY`.

## Admin panel

`admin.html` (linked as "Store admin" in the footer). Accounts are made in Supabase (Authentication), with `app_metadata.role = "admin"`.

- **Dashboard:** revenue, orders, average bill, customers, pieces out, and the share returned or cancelled, each compared with the previous period. Charts show revenue over time, by category, by age group, by gender and by channel, plus best sellers and low stock. Filters: date range, category, gender, age group, channel and status.
- **Orders & bills:** change an order's status inline, print the bill, delete an order, export CSV.
- **Customers:** accounts created at checkout. Add, edit or delete them, see each one's order history, export CSV.
- **Products & stock:** add, edit or delete products and set stock inline. Uploads take a photo (2:3) and an optional video (9:16).
- **Offers, Runway banners, Reels, Reviews, FAQs:** add, edit, delete, reorder, and show or hide. Every upload field states the required size and ratio and checks the file you choose.
- **Settings:** shop details, tax, and the Google Places key and place ID used by the reviews sync.

The backend is Supabase. Its schema is in `supabase/migrations/20261210_shop_admin.sql`. Orders are priced in the database by `place_order()`, and only users with `app_metadata.role = 'admin'` can write.
Google reviews sync through the `reviews-sync` edge function, once a key and place ID are added in Settings.
Saree photographs added from Unsplash are free to use under the Unsplash licence, and each one keeps its photographer credit in `data.js`.
