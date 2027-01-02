# posters on touch screens

On a phone the strip could not be swiped, its posters stood 66px tall in grey,
and the modal scrolled the page behind it and led nowhere but back. This gives
touch screens their own behaviour. Desktop stays as it is.

"Touch" is `(hover: none) and (pointer: coarse)`, in the stylesheet and script.

## what it does

- **Strip**: swiped by hand, no drift, each poster once. Up to 220px tall, in
  colour, snapping to the centre. The poster nearest the centre plays, unless
  reduced motion is asked for. At either end the end poster counts as nearest.
- **Modal**: solid black, page locked. Swipe sideways between posters; swipe
  down, tap off the poster or tap close (44px) to leave. Pinch zoom still
  works, and swiping down does not close a zoomed poster. Closing leaves the
  strip at the last poster seen.
- **Loading**: the strip's copy shows at once, a 1200px copy replaces it. Only
  the poster being looked at is fetched.

## approaches

- **Native scroll snap and dialog**: chosen. Little script, real momentum.
- A carousel library: weight for little gain.
- Swipes on top of the drift: two motions fighting each other.

## plan

1. `src/lib/poster-swipe.ts`, tested: `nearestPoster` and `isDismissal`.
2. A `phone` size in `posters.ts`; slides in `PosterCarousel.astro`.
3. Touch rules in `carousel.css`; touch behaviour in `poster-carousel.ts`.
4. Check in a browser: phone swipes, modal, rotation, desktop unchanged.
