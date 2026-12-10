# Aarani Boutique

Live: https://mugunth01.github.io/aarani-boutique/

A demo storefront for a Chennai boutique: a cinematic runway hero (wedding, casual and party scenes with walking clips),
an AI Try-On Studio that dresses a shopper's own photo, editorial collections, quick view, shop filters, bag and wishlist.

## Imagery
All model, runway, dressing-room and editorial images are AI-generated with **Qwen-Image** (Apache-2.0) and the runway
clips with **Wan 2.2 TI2V-5B** (Apache-2.0), both on a Modal GPU from GitHub Actions:
Actions -> *Generate site imagery (Modal)* -> Run workflow (`gen_images.py` or `gen_videos.py`, optional names and seed).
Prompts live in `modal/assets.json`; output lands in `assets/gen/`.

## AI try-on
`supabase/functions/tryon` -> FASHN VTON v1.5 on Modal (`modal/fashn_tryon.py`), with the free IDM-VTON Space as backup.
The provider is chosen server-side, so the site never holds an API key.

## Own AI GPU on Modal (FASHN VTON v1.5)

FASHN VTON v1.5 (Apache-2.0, commercial use allowed) runs on a Modal L4 GPU that switches off when idle.
Modal's free Starter plan includes $30 of compute a month (roughly 3,000–6,000 try-ons).

Deploy from GitHub (no laptop needed):

1. Repo **Settings → Secrets and variables → Actions → New repository secret**, add
   `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET` (from modal.com → Settings → API Tokens) and `TRYON_KEY`
   (the private key stored in Supabase `app_config.modal_key`).
2. **Actions → Deploy AI try-on GPU (Modal) → Run workflow.**

The first run builds the image and downloads about 2 GB of weights (10–20 minutes), then saves the
Modal URL into Supabase automatically. Later edits under `modal/` redeploy on push.

If Modal is unreachable the site falls back to the free IDM-VTON Space automatically.
Set a spending limit in Modal's workspace settings so it can never bill past the free credit.

## Admin panel

`admin.html` (linked as "Store admin" in the footer). Demo login: `admin@example.com` / `admin123`, so change it before a real handover.

- **Dashboard:** revenue, orders, average bill, customers, pieces out, and the share returned or cancelled, each compared with the previous period. Charts show revenue over time, by category, by age group, by gender and by channel, plus best sellers and low stock. Filters: date range, category, gender, age group, channel and status.
- **Orders & bills:** change an order's status inline, print the bill, delete an order, export CSV.
- **Customers:** accounts created at checkout. Add, edit or delete them, see each one's order history, export CSV.
- **Products & stock:** add, edit or delete products and set stock inline. Uploads take a photo (2:3) and an optional video (9:16).
- **Offers, Runway banners, Reels, Reviews, FAQs:** add, edit, delete, reorder, and show or hide. Every upload field states the required size and ratio and checks the file you choose.
- **Settings:** shop details, tax, and the Google Places key and place ID used by the reviews sync.

The backend is Supabase. Its schema is in `supabase/migrations/20261210_shop_admin.sql`. Orders are priced in the database by `place_order()`, and only users with `app_metadata.role = 'admin'` can write.
Google reviews sync through the `reviews-sync` edge function, once a key and place ID are added in Settings.
Saree photographs added from Unsplash are free to use under the Unsplash licence, and each one keeps its photographer credit in `data.js`.
