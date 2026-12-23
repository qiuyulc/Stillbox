# Stillbox website

React, TypeScript, and Vite multi-page site. The four HTML entry points keep the existing GitHub Pages URLs: Chinese and English homepages, plus a separate guide in each language. The production build prerenders all four pages, then hydrates them on the client. The homepage walkthrough uses selectable screenshots and respects reduced motion.

```sh
pnpm --dir website install --frozen-lockfile
pnpm --dir website dev
pnpm --dir website typecheck
pnpm --dir website build
pnpm --dir website preview
```

Edit pages in `src/pages/`, shared layout and Motion components in `src/components/`, bilingual copy in `src/content/`, and images in `public/`. The build regenerates the repository's `docs/` folder; commit that output alongside the source when deploying through GitHub Pages.
