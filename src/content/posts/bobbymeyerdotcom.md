---
draft: true
tags: [project, typography, design-systems, print]
stack: [typescript, astro]
---

<!--
  Draft from the README and docs. Facts are checked; the voice and the "why"
  are guesses and want rewriting. `draft: true` keeps it off the site.
-->

There is nothing to update on this site. Every project on it is a repository
on GitHub, and the site is a list of those repositories plus a few lines of
configuration each: a title, a colour, a picture. The description, the README,
the version and the dates all come from GitHub when the site is built.

Netlify builds it when I push here, and a scheduled job asks for a build every
three hours whatever happens. So the index sorts itself by what I last worked
on. Push to an old project and within three hours it is back at the top of
its group. Archive one and it sinks to the bottom and stays there.

If a repository can't be read, the build fails. I would rather the site stay
as it was yesterday than go out with a project missing its README.

The notes, like this one, are the only part I write here. A repository can
say what a project is, how to run it and what changed. It can't say why I
made it, so that goes in a note set above the README.

The rest is ordinary. It is Astro and TypeScript. The type is Archivo, served
from this domain so nothing waits on Google. The colours are a set of ten
mid-century printing inks. The picture a link unfurls into is drawn at
build time from the same title and colour as the card. The contact form posts
to Netlify, and I reply by email.

The source is public, linked above, if you want to see how any of it works.
