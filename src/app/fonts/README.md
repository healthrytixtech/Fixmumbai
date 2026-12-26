# Brand fonts

Inter and Manrope, as named by the Healthrytix brand token sheet
(`src/styles/brand-tokens.css`).

These are committed rather than fetched, for three reasons:

1. **The brand sheet asks for it.** Its own note reads: "For production,
   self-host fonts or configure your approved font provider and privacy
   settings."
2. **`next/font/google` is a build-time network dependency.** It downloads the
   CSS and font files from `fonts.googleapis.com` during `next build`. When CI
   cannot reach Google, the build fails inside the loader rather than degrading
   — which is exactly what happened. Committing the files makes the build
   deterministic and offline-capable.
3. **Privacy.** The pilot's baseline is no non-essential third-party calls.
   Self-hosting means no request to Google from a visitor's browser, and none
   from the build either.

Both files are the **latin** subset, **variable** weight axis, so one file per
family covers every weight the brand uses (Inter 400–700, Manrope 500–800).

| File | Family | Axis | Bytes |
|---|---|---|---|
| `Inter-latin-variable.woff2` | Inter | `wght` 100–900 | 48,368 |
| `Manrope-latin-variable.woff2` | Manrope | `wght` 200–800 | 24,532 |

Wired up in `src/app/layout.tsx` with `next/font/local`, which fingerprints them
and serves them from our own origin.

## Updating

Request the CSS with a modern browser User-Agent (otherwise Google serves TTF),
take the `latin` block's `.woff2` URL, and replace the file in place:

```
curl -A "<modern browser UA>" \
  "https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap"
```

## Licence

Both families are licensed under the SIL Open Font License, Version 1.1. See
`OFL.txt`. The licence permits redistribution of the font files, including
bundled with this application.
