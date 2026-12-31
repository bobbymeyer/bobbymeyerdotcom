# development

`npm run build` produces a static site in `dist/`. `npm run preview` serves it.

Both read GitHub. Unauthenticated that is 60 requests an hour, which is enough
for a few projects but not for a day of rebuilds — put a token in `.env` and it
becomes 5,000:

```
GITHUB_TOKEN=ghp_…
```

It needs no scopes; every repository on the site is public.

The contact form only submits on Netlify (production or `netlify dev`). Plain
`npm run dev` will show an error if you try to send.

## checks

`.github/workflows/ci.yml` type-checks and builds on every push. The build is
a real check here rather than a formality: it reads every repository in
`src/projects.ts`, so one that has been renamed, made private or deleted fails
CI instead of failing a deploy.

```bash
npm run check      # astro check
npm run build
```

## branching

Default branch is `main`. Push directly; Netlify rebuilds on push.

## license

Site content © Bobby Meyer. Code MIT, take what's useful.
