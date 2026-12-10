# Aarani Boutique: red-team UI/UX audit (pass 2) and green-team fixes

| # | Area | Finding (red team) | Fix (green team) |
|---|------|--------------------|------------------|
| 1 | Navigation | "Collections" only opens a dropdown to shop pages; nothing reaches the editorial collections section. | Clicking "Collections" scrolls to the collections section; the dropdown keeps the shop links and adds "All collections". |
| 2 | Navigation | Sections other than the studio have no offset for the fixed bar, so headings land under it. From a shop page the scroll starts before layout settles. | One `scrollToSection()` that subtracts the bar height, runs after the view switch and re-checks once images settle. |
| 3 | Navigation | No sign of where you are on the page. | The nav link for the section in view is highlighted. |
| 4 | Hero | Copy is generic; the eyebrow, title and line fade in as one block; the button carries a decorative arrow. | Title lines rise from masks one by one; scenes change with a curtain wipe; "Worn on the runway" credits link to the two outfits shown; a second action opens the try-on. |
| 5 | Hero | Runway clips are 720p, stretched to full width and visibly soft. | Clips regenerated, upscaled with Real-ESRGAN to a 1920 master at higher bitrate; stills upscaled the same way. |
| 6 | Studio | The dressing room is always the women's ethnic room, even for suits and sherwanis. | Men's garments switch to a menswear studio (walnut panelling, spotlights) with a crossfade. |
| 7 | Studio | "OUTFIT PREVIEW" and other all-caps pills shout. | Sentence case pills. |
| 8 | Template tells | Tracked all-caps labels above every heading, "01 · Collection" numbering on content that is not a sequence, arrows on buttons. | Removed; headings carry the page. |
| 9 | Missing from reference | No rail of hangers, no bridal showcase, no motion/reels section. | Added a 3D brass rail with filter counts and lift-off detail, a curved bridal carousel and a 3D runway-film arc. |
| 10 | Product cards | Colour dots on a card jump to a different product's quick view. | Dots swap the card's photo, name and price in place. |
| 11 | Home | The product grid repeats what the rail now shows. | The rail is the home browsing surface; full grids stay on shop pages. |
| 12 | Ticker | Fast, loud marquee competes with the studio. | Slower, smaller, quieter. |
| 13 | Performance | Non-active runway clips preload in full. | Only the first clip preloads; others load metadata until shown. |
