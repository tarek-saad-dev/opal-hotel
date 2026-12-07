# OPAL POOLSIDE — Premium Frontend Direction
**Approved:** 17 November 2026
**Stage:** Visual-first UI development / no production launch

## Design decision
- The former hotel listing is **inspiration for the hotel's visual identity and content structure**, not a pixel-perfect source to clone.
- The intended look is **Heritage Luxury × Modern Editorial**: warm Egyptian architectural character, generous whitespace, refined serif typography, mineral/earthy colors and restrained movement.
- Deliver a highly polished **desktop AND mobile** first. Heavy business content, booking inventory, payment, reviews management, customer accounts and backend features are **deferred**.
- Existing pages and interactive demos must not imply functional checkout or successful submission.

## First implemented design system (proposed visual direction)
| Token | Value | Meaning |
| --- | --- | --- |
| Deep Forest | `#162922` | Header / footer / brand depth |
| Forest | `#29463E` | Primary actions |
| Porcelain Cream | `#FAF8F2` | Main page |
| Soft Stone | `#F3F0E8` | Secondary surfaces |
| Sand | `#D1BB9C` | Decorative accents |
| Champagne | `#E7D3B6` | Luxurious warmth |
| Ink | `#28352F` | Body text |
| Editorial type | Cormorant Garamond, Georgia fallback | EN display |
| UI type | DM Sans, Helvetica fallback | EN body |
| RTL | Cairo, Tahoma fallback | Arabic |

These are **creative proposal tokens**, not measured original CSS. Use CSS custom properties for future adjustment.

## Phase 1 UI scope
1. Transparent-to-solid header, typographic wordmark (temporary until official logo is supplied), desktop navigation, responsive full-screen mobile navigation.
2. Full-bleed cinematic hero with elegant overlaid heading, scene arrows, gallery shortcut, story CTA, scroll cue, and subdued transitions respecting reduced-motion.
3. Elevated booking bar with real date inputs, check-in/check-out constraints, demo guest counter, keyboard-accessible controls and a non-deceptive preview-only state.
4. EN/AR layout and RTL consideration for masthead and booking.
5. Continue to show the established overview, facilities, gallery, location, rooms and forms below the masthead, with refined typography/surfaces. Refinement of those sections is a later pass.

## Images
- Current hero and gallery photos from Unsplash are **illustrative concept photography — not Opal Poolside photos**.
- The live UI explicitly displays an illustrative photo disclaimer.
- Do **not** confuse third-party booking pages with hotel ownership, redistribute their material or present illustrative room images as actual inventory.
- Before publication, replace with licensed/owner-approved, locally served hotel photos and the official logo.
- If network images fail, hero shows an editorial arch artwork fallback; image gallery shows a local neutral placeholder.

## Functional intent
- Scene next/prev and photo lightbox work.
- Mobile menu opens/closes; Escape closes overlays.
- Date inputs enforce checkout after check-in; guests count controls operate (1–10 adults, 0–10 children).
- Booking CTA **only** jumps to existing rooms preview/notice. No request goes to a reservation backend.
- No payments, reviews or contact submissions are sent to external services.

## Acceptance criteria
- `npm test`, `npm run typecheck`, and `npm run build` all pass.
- Browser screenshots checked at 1440, 768, 390px in EN/AR.
- No horizontal overflow, no JS page errors, navigable CTA/menu/guest dropdown, accessible labels.
- Recheck with approved photos on actual mobile Safari and Chrome before launch.
- No deploy or production booking activation in this phase.

## Next design pass
- Bespoke editorial room cards and gallery grid using approved actual hotel photos.
- Typography, micro-motion and section transition polish.
- Footer/contact language, accessibility, SEO after real content arrives.

## Event identity (owner direction, December 2026)
The featured homepage card and immersive event landing use Opal Poolside’s existing Heritage Luxury palette, not the source project's gold/black/brown treatment. Use the shared forest, porcelain cream, soft stone, sand and champagne variables from `src/app/premium.css`; tonal forest derivatives are for scrims and decorative effects only. Primary CTAs use porcelain cream on deep forest, matching the homepage hero. Preserve the approved responsive layout, typography, motion, commerce gates and original CMS artwork. Test EN/AR at 1440, 768, 390 and 320px with isolated event fixtures before merge.

Event banner mode follows the Zalina reference's horizontal announcement within the top of the homepage hero, below the navigation (not a separate section). Reuse the event card's palette, decorative SVG, icons and public edition authorization. Keep original artwork contained rather than cropping it. Private banner previews remain read-only. Verify both modes, EN/AR, no-image fallback and closed-sales state in browser fixtures.

## Homepage cinematic motion (December 2026)
Inspired by Creative Marketing's SectionBridge, Reveal, DeviceShowcase and ScrollProgress. Use the existing Opal forest/cream/sand palette and a single homepage-scoped IntersectionObserver + passive requestAnimationFrame scheduler, rather than adding Framer Motion. Two decorative localized bridges follow visible CMS section ordering, before rooms and reviews only when another section precedes them. Whole-block text entrance preserves Arabic shaping; cards stagger once, actual photo frames move in opposite directions, existing gallery tiles move subtly without new image requests or carousel duplication. A thin page progress indicator is noninteractive. Motion does not hide or gate server-rendered content before hydration; respect reduced motion, data saver, slow-2g/2g and tab visibility. No scroll hijack, forced snapping, pricing, CMS schema, checkout or event behavior changes. Test full motion and static fallback at 1440/768/390/320 EN/AR, scroll reversibility, progress, focus and overflow. The existing Next.js streamed route loading boundary still requires its inline HTML insertion scripts; test motion fallback with application hydration bundles blocked, separately from the framework's complete JavaScript-disabled behavior. A dedicated auto-scrolling gallery or extra images are not introduced in this pass.

## Kinetic Typography V2
Owner-approved bolder editorial choreography: giant translucent outline words, separate entry/focus/exit viewport phases, opposing layers, architectural arch and section numbers, approved photo text masks, English letter spread (never split Arabic glyphs), motion trails, Nile curve, seal, diagonal gallery type, day-use outline fill, reviews quote, event hero treatment and closing wordmark. A three-chapter decorative story uses native sticky only above 900px with motion allowed; mobile/static/reduced mode is a compact non-sticky layout. A desktop-only pointer mask uses the existing homepage rAF pipeline. Keep decoration aria-hidden and pointer-transparent, preserve CMS section order, image rights and original checkout controls. Use actual decoded photo currentSrc (browser may revalidate its cache); no extra image asset, library, or permanent loop. Static fallback before hydration remains visible; no claims that fully disabled JavaScript bypasses Next streaming. Gallery/day-use/photo effects appear only when respective CMS or catalog content is available. Tests exercise reversible viewport motion, chapters, reduced motion, hit-test safety and responsive layout. Do not merge until actual browser screenshots reviewed and CI passes.
