# todo

The about page introduces you, the index says what you work on, and the
colophon says how the site works. What is still missing is the one thing
only you can write.

## Write the featured notes

`featured` in `src/projects.ts` buys a project the top of the index. What it
is supposed to buy the reader is the part only you can write, and the
featured notes are still a sketch or a line of tags and little else.

Per featured project, a few hundred words: why you built it, the constraint
or the joke at the heart of it, what turned out to be hard, what you would do
differently. The note sets above the README, and the three fields it has to
be interesting in are what the project page is laid out around.

Currently featured: `music for bus stops`, `succession`, `funcooker`. Change
the list if it is not the right three.

## Smaller

- **Lockfile.** `package-lock.json` is gitignored, so CI installs with
  `npm install` and two runs can resolve different trees. Committing it and
  switching `.github/workflows/ci.yml` to `npm ci` makes builds reproducible.
- **The its-swiss specimen** is an iframe with a hardcoded `height="7800"`
  fallback and a script that corrects it once the frame reports its own
  height. Fine, but it is a lot of machinery for one embed.
