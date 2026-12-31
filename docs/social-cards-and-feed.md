# social cards and feed

## social cards

A link to this site unfurls into a picture, and that picture is drawn here at
build time: `/og/<slug>.png` for each project, `/og/site.png` for every page
that is not one. 1200×630, which is what every platform crops to, and PNG,
which is the part that matters — Twitter, Facebook, LinkedIn, Slack and
iMessage all decline to render an SVG in a preview, and five of the eight
splashes on this site are SVGs.

Satori lays the card out from `src/lib/og.ts` and hands back SVG; sharp
rasterises it. The splash is flattened to a PNG over the project's ink first,
because it may itself be an SVG and nesting one inside another renders on your
machine and not on the build. Emoji are dropped from the title — Satori has no
glyph for one without an emoji font bundled, and the card's right-hand third is
already the project's own artwork.

Check one after changing the card: `npm run build`, then open
`dist/og/site.png`.

## feed

`/rss.xml` lists the projects, dated by their last change rather than by when
they were first published — it is a feed of what moved. Linked from every page
via `<link rel="alternate">` in the document head.
