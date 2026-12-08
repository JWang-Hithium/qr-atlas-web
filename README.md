# QR Atlas

A static React and TypeScript app built with Vite.

## Development

Requires Node.js 22+ and pnpm 12.26.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

## Plant point data

Keep the source CSV at `data/axis_table.csv`. The CSV is ignored by Git and
is expected to have `id`, `x`, `y`, `heading`, and `type` columns. Convert it
with:

```sh
pnpm convert:data
```

This runs `scripts/csv-to-json.mjs` and writes
`public/data/axis_table.json`. The JSON uses a `plant-local` coordinate system;
`x` and `y` are meter coordinates, not longitude and latitude. The map renders
each point as a 3 px square over a 10 m square grid. The square size scales
inversely with map zoom, keeping markers visible while preserving their
positions. Scroll or pinch to zoom and drag to pan; hover over a point on
desktop or press it on mobile to see its details.
Use the floating search box to find a point by ID; the first matching point is
centered at maximum zoom. IDs remain strings, while `x`, `y`, `heading`, and
`type` are numbers.

The converter is not run automatically during `pnpm build`. Run it after
updating the CSV, then commit the generated JSON if it is intended to be
published. Files in `public/` are included in the deployed site and are
publicly accessible.

## Build

```sh
pnpm build
pnpm preview
```

Vite writes the production site to `dist/`.

## GitHub Pages

The workflow in `.github/workflows/deploy.yml` deploys on pushes to `main`.
Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**.
The app is configured for the `/qr-atlas-web/` project-pages path.
