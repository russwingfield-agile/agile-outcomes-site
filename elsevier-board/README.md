# Elsevier A&G squad board (unlisted, illustrative)

A zoomable board for a 30-minute interview. Everything on it is illustrative: squad grouping, names, products and every number.

- Source: this folder (React, TypeScript, Vite, d3-zoom, Framer Motion, SVG). Built output is committed to `../public/elsevier-board/`, so the site's existing "no build command" Cloudflare setup serves it unchanged.
- Page: `/elsevier-board/`. It is not linked from anywhere. It carries `<meta name="robots" content="noindex">` and an `X-Robots-Tag: noindex` header (`../public/_headers`). Do not add it to a sitemap or robots.txt.
- Data: one generated file, `public/data.json`, from `scripts/generate-data.mjs` (seeded: same seed, same file). The board fetches it at load. Three lenses, all from data Jira and GitHub already hold: Outcomes (share of finished Jira work linked to an outcome) and Delivery (average of cycle time from started to live, deploy frequency, and planned work finished) and Adoption (spec-driven development, GitHub EMU and AI tooling steps plus Jira tidiness; how I would track it). A cluster's colour is the plain average of its measured squads.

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

1 to 3 lenses, T table view, Esc zooms out one level, Tab and arrow keys move between clusters and squads, Enter opens.
