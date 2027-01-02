# posters on touch screens

On a phone the strip could not be swiped, its posters stood 66px tall in grey,
and the modal scrolled the page behind it and led nowhere but back. This gives
touch screens their own behaviour. Desktop stays as it is.

"Touch" is `(hover: none) and (pointer: coarse)`, in the stylesheet and script.

## what it does

- **Strip**: swiped by hand, no drift, each poster once. Up to 220px tall, in
  colour, snapping to the centre. The poster nearest the centre plays, unless
  reduced motion is asked for. At either end the end poster counts as nearest.
- **Modal**, the strip's and the gallery's: solid black, page locked. Swipe sideways between posters; swipe
  down, tap off the poster or tap close (44px) to leave. Pinch zoom still
  works, and swiping down does not close a zoomed poster. Closing leaves the
  strip at the last poster seen.
- **Loading**: as on desktop, but a phone is given an animated poster's 800px gallery
  copy, about half the weight of the full one.

## approaches

- **Native scroll snap for the strip, swipes on the existing modal**: chosen.
  The modal already has captions, progress and its travel back into the page;
  a second row of slides would have to repeat all three.
- A carousel library: weight for little gain.
- Swipes on top of the drift: two motions fighting each other.

## plan

1. `src/lib/poster-swipe.ts`, tested: `nearestPoster` and `swipeOf`.
2. The gallery's copy carried by `PosterButton.astro` for phones.
3. The strip: `carousel.css` and `poster-strip.ts`. The modal: `posters.css`
   and `poster-modal.ts`.
4. Check in a browser: phone swipes, modal, rotation, desktop unchanged.
