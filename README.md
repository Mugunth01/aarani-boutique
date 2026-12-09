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
