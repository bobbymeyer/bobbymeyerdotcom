# how the index works

The index is a list of projects, and a project is a GitHub repository. At build
time each repo in `src/projects.ts` is read for its description, its README and
its latest release or tag.

The order is three bands — featured, live, archived — and inside each one the
last commit on the repo's default branch, so a project that moves comes back to
the top of its band on the next build. Every card is one field wide; featuring
is carried by the order alone. See **Tags**.

A project page is one column. The header is the date, the title, the summary,
then the facts: source, about (the note's subject tags) and built with (its
stack). Each tag and stack name links to `/projects?tags=<name>`. The facts run
on one line from 1200px and stack below it. The note and the README follow at
the full width.

Nothing here is checked in. Push to a project, and the site says so the next time
it builds.

## adding a project

One entry in `src/projects.ts`:

```ts
{
  repo: 'bobbymeyer/pandatone',   // owner/repo. Public repositories only
  title: '🐼 Pandatone',           // optional; defaults to the repo name
  summary: 'A unix inspired color tool',  // optional; defaults to the GitHub description
  tags: ['featured', 'interactive'],      // optional; see below
  bg_color: POST_PALETTE.vermillion,      // fills the 16:9 splash field
  splash: '/posts/pandatone/splash.svg',  // optional, laid over that field
  run: '/pandatone/',             // optional; where it runs on this domain (see netlify.toml)
  slug: 'pandatone',              // optional; defaults to the repo name
  draft: true,                    // optional; visible in dev, not in the built site
}
```

The build **fails** on a repo it cannot read, rather than quietly shipping a page
with nothing on it. `npm run dev` warns and carries on without it.

## adding a post

A post is a note with no repository behind it: `src/content/posts/<slug>.md`,
tagged `post`, with no entry in `src/projects.ts`. It lives at
`/posts/<slug>` beside the projects, sorts among them by date, and is
counted in the same filter, where "posts" appears under "what".

With no repository to ask, it says in its frontmatter what GitHub would have:

```yaml
title: ⭕ circle packer         # required
summary: a poster of packed circles, after Kusama Yayoi
date: 2026-10-31                # required; the index sorts on `updated ?? date`
updated: 2026-11-04             # optional
color: orange                   # a name from src/palette.ts; fills the splash field
splash: /posts/circle-packer/splash.png
sketch: circle-packer           # optional; makes it interactive
tags: [post, generative, typography]
stack: [typescript]
```

It has no README and no version, and its page has no source in the facts. A post missing its title or its date stops the build.

## tags

Two, both declared in `src/projects.ts`, both acted on by the index. A typo in
either is a type error rather than a tag that quietly does nothing.

| Tag | What it does |
| --- | --- |
| `featured` | Sorted above everything unfeatured on the index, however recently anything moved. Position is all it buys. |
| `interactive` | The project runs on its own page, so its splash gets a registration target in the corner and the index prints a legend beside the heading saying what the mark means. |

An `interactive` project needs one of these, or the build stops:

| Field | Where | On the project page |
| --- | --- | --- |
| `sketch` | the note's frontmatter | the sketch runs under the header, above the note and the readme |
| `run` | the entry in `src/projects.ts` | a "Run in Browser" button to that path, above the note |

Archiving still beats featuring: an archived repository sorts to the bottom
whatever it is tagged, because archiving is the last commit a project gets and
that commit should not put a finished project back at the top.

A featured project is asking for the thing only you can write — see
`TODO.md`.

## writing a note

A project can have a note — the part only you can write, set above the README:
`src/content/posts/<slug>.md`, named for the project's slug.

```yaml
---
tags: [generative, color, p5]
---
markdown body…
```

There is barely any frontmatter. The title, summary, colour and splash are
declared once in `src/projects.ts`; the version, the dates and the README come
from GitHub. `draft: true` keeps an unfinished note off the site without hiding
the project.

`tags` is what the note is about, and the about page collects them — see
**Interests**. A note may be tags and nothing else: a project with something to
declare and nothing written about it yet gets a frontmatter-only note, and the
project page skips the empty article rather than setting one.

**Palette** — pick one from `src/palette.ts` (mid-century inks):

| Name | Hex |
| --- | --- |
| vermillion | `#E03A2B` |
| orange | `#F15A24` |
| yellow | `#F5C400` |
| green | `#3D9970` |
| teal | `#00A3A0` |
| blue | `#2F6FED` |
| violet | `#5B4BB7` |
| magenta | `#E83A75` |
| cobalt | `#0047AB` |
| rust | `#B7410E` |
