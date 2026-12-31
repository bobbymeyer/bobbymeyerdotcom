# deploy

## keeping it up to date

Netlify rebuilds when this repo is pushed to, and knows nothing about a push to
any other one. `.github/workflows/refresh.yml` is the clock: every three hours it
asks Netlify for a build, which re-reads GitHub and re-sorts the index. Two
one-time settings, both described at the top of that file:

- `NETLIFY_BUILD_HOOK` — a build hook URL, in this repo's Actions secrets.
- `GITHUB_TOKEN` — in Netlify's environment, so the build reads the API at 5,000
  requests an hour instead of 60. It needs no scopes; every repo on the site is
  public.

Run the workflow by hand from the Actions tab when a change should not wait.

Responses are cached under `.cache/` for ten minutes so that editing a stylesheet
does not re-read GitHub on every save. A Netlify build starts without it and
always reads fresh.

## contact form (Netlify)

The contact page uses [Netlify Forms](https://docs.netlify.com/forms/setup/) — no extra
service. After the first deploy with the form live:

1. Netlify dashboard → your site → **Forms** — confirm `contact` appears
2. **Form notifications** → **Add notification** → **Email** → your address

Optional: enable honeypot (already in markup) or Akismet under **Forms** → **Spam
filters**. Free tier includes 100 submissions per month.
