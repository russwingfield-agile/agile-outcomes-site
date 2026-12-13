# Elsevier A&G squad board (unlisted, illustrative)

A zoomable board for a 30-minute interview. Everything on it is illustrative: squad grouping, names, products and every number.

- Source: this folder (React, TypeScript, Vite, d3-zoom, Framer Motion, SVG). Built output is committed to `../public/elsevier-board/`, so the site's existing "no build command" Cloudflare setup serves it unchanged.
- Page: `/elsevier-board/`. It is not linked from anywhere. It carries `<meta name="robots" content="noindex">` and an `X-Robots-Tag: noindex` header (`../public/_headers`). Do not add it to a sitemap or robots.txt.
- Data: one generated file, `public/data.json`, from `scripts/generate-data.mjs` (seeded: same seed, same file). The board fetches it at load. `config.weights` (and the other rules in `config`) can be edited in the built `data.json` directly: the board recomputes overall scores, cluster shades and the rules panel from them.

```
npm install
npm run gen       # regenerate public/data.json
npm run dev       # local dev server
npm run build     # gen + typecheck + build into ../public/elsevier-board
npm run check:colours
```

## Checks

- `npm run check:colours`: colour-blind simulations (protanopia, deuteranopia, tritanopia), a crude screen-share compression model, text contrast on every shade, edge and focus-ring contrast.
- Open the page with `?sim=deuteranopia`, `?sim=protanopia`, `?sim=tritanopia` or `?sim=greyscale` to see the board through a simulation.

## Keys

1 to 4 lenses, D where lenses disagree, I initiatives, T table view, Esc zooms out one level, Tab and arrow keys move between clusters and squads, Enter opens.
