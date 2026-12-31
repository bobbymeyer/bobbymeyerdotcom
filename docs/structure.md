# structure

```
src/
  projects.ts              # the list of projects — which repos, what colour, what tags
  site.ts                  # the name, the lede, the place — shared by index, about, cards
  lib/
    github.ts              # the GitHub API, with an on-disk cache
    github-text.ts         # readme HTML, tidied
    project-entries.ts     # a repo + its note, assembled into a page
    og.ts                  # the social card, drawn at build time
  pages/
    index.astro            # about — the root, who this is and what the work counts up to
    projects.astro         # the index — the grid, and the tag filter over it
    posts/[...slug].astro  # one project page
    og/[slug].png.ts       # /og/<slug>.png, one card per project + /og/site.png
  components/
    RegMark.astro          # the registration target on an interactive splash
  content.config.ts        # the note schema (there is barely any)
  content/posts/           # optional note per project, named for its slug
  layouts/Base.astro       # HTML wrapper, meta and social tags
  scripts/
    project-filter.ts      # narrowing the grid to several tags, in the browser
    sketch-fallback.ts     # what an interactive piece says when it cannot load
  styles/                  # fonts, global, home, post, project, page (contact form)
  assets/fonts/            # Archivo TTF — for drawing cards, never served
  breakpoints.ts           # shared layout widths (sync with global.css)
public/
  posts/<slug>/            # per-project images
  fonts/                   # Archivo woff2 — self-hosted, see src/styles/fonts.css
  robots.txt
.github/workflows/
  ci.yml                   # type-check and build, on every push
  refresh.yml              # the clock that asks Netlify to rebuild
TODO.md                    # what this site still needs, in order
```
