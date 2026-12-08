# QR Atlas

A React and TypeScript app built with Vite.

## Development

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Create and preview a production build locally:

```sh
pnpm build
pnpm preview
```

## GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and deploys the app when
changes are pushed to `main`. In the repository settings, set **Pages → Build
and deployment → Source** to **GitHub Actions**.

The published site is served from `/qr-atlas-web/`; Vite applies that base path
only in GitHub Actions builds. Source files stay in `src/`, static files in
`public/`, and the generated `dist/` directory is uploaded as a deployment
artifact rather than committed.
