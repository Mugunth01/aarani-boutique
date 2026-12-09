# Red-team audit: Aarani Atelier v2 (3D mannequin build)

## Look and feel
1. Black, gold and velvet-red palette reads theatrical and heavy, not premium retail. Muted text on black falls below comfortable contrast.
2. Bodoni at 112px next to small grey labels: too many sizes, no consistent type scale.
3. Gold gradients on every button, ring and rod: decoration competes with the clothes.
4. Velvet-stripe curtain on every page change looks like a stage prop and slows browsing.

## Models and product
5. Procedural mannequins: faceless, long torso, short arms, cone-shaped garments. They read as toys.
6. Walk cycle is robotic and repeats the same two outfits forever.
7. Hanger thumbnails are garment-only renders that look like floating shells.
8. No real photography anywhere. Nothing shows a real fabric, face or fit.

## Layout and overlaps
9. Room view: the product card covers the model's arm at 720 to 900px; the rail covers the model's legs and feet.
10. "Drag the model" hint collides with the rail on short screens.
11. Mobile room: the tabs sit over the model's head and the product card overlaps the rail.
12. Home is a single screen. No products are visible until two clicks deep.
13. Main navigation disappears on phones and there is no menu button.

## Interaction
14. Try-on needs manual shoulder taps and pastes a flat shell. It is not live.
15. Checkout has no direct WhatsApp hand-off and no order summary per look.
16. The loader renders 48 thumbnails before anything shows (slow first paint).
17. Content lives inside a WebGL canvas, so screen readers get almost nothing.

## Fixes in v3
- Light editorial theme: ivory, ink, one maroon accent, fine gold rules. Two typefaces, five sizes.
- Real photographs of real models (Unsplash, credited), swappable for the boutique's own shoot.
- Home becomes a scrolling story: split Women/Men entry, marquee, pinned horizontal "new this season", reveal tiles, stacked renting steps, lookbook.
- Dressing rooms use a fixed grid: stage, details and rail never overlap at any width.
- Hangers carry real photos. A tapped look flies to the stage and the model photo changes with a wipe. Runway mode cycles looks with a different transition each time.
- Live camera try-on: the body tracker finds the shoulders and hips on the model photo and on the shopper, cuts the outfit out of the model photo and fits it to the shopper in real time.
- Mobile menu, WhatsApp checkout, readable HTML content, fast first paint.
