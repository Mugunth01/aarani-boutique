# Aarani Boutique · demo storefront with AI try-on

Live: https://mugunth01.github.io/aarani-boutique/

## What it does
- Boutique storefront: video banner, category circles, rotating 3D showroom, new arrivals, hanger rail, occasions, Instagram grid, newsletter.
- Shop with filters and search, product pages with rent or buy, sizes, wishlist and WhatsApp enquiry.
- **AI try-on**: upload a full-length photo (or pick a sample model), choose an outfit, and get a picture of yourself wearing it. Before and after slider.
- Bag and trial booking saved to Supabase, with a WhatsApp hand-off.

## Backend (Supabase project `aarani-boutique`)
- Edge function `tryon` (source in `supabase/functions/tryon`). Calls the free IDM-VTON Hugging Face Space. If the secret `FAL_KEY` is set it uses Kling Kolors on fal.ai instead (better for sarees, lehengas and gowns, about US$0.07 per image). Optional secret `HF_TOKEN` raises the free daily GPU quota.
- Tables: `tryon_jobs`, `fitting_requests`, `subscribers`. Buckets: `tryon-input` (private, photos deleted after each try-on), `tryon-output` (public results).

## Customise for a boutique
Edit `data.js`: `SHOP`, `PRODUCTS`, `CATS`, `MODELS`. Photos can be any https image URL.

Photos from Unsplash, runway video from Mixkit (free licences). Brand, prices and contact details are samples. IDM-VTON is licensed for non-commercial use; use a commercial provider (fal.ai, FASHN) for a live shop.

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
