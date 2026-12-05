# Swoo’s PUGs Balancer — Landing Page (`pb.swoo.cc`)

Static Astro landing page for **Swoo’s PUGs Balancer**, deployed to [https://pb.swoo.cc](https://pb.swoo.cc/) via Cloudflare Workers Static Assets.

## Features

- Matches the app’s Cozy Midnight (dark) and Pastel Cotton Candy (light) design tokens with a zero-FOUC theme toggle
- Real screenshots captured from the app (`Balance`, `Captain Draft`, and `Post-Match Timeline`), optimized to responsive WebP by Astro
- Automatic visitor OS detection (Windows, macOS Apple Silicon / Intel, Linux, mobile) for the hero download CTA
- Automatic GitHub Releases sync (`releases/latest`, cached 15 minutes in `sessionStorage`) so new releases update version numbers and download links without redeploying
- Click-to-copy Overwatch Workshop preset codes (`KS6KEJ`, `NQ4XK`)

## Commands

```bash
# Install dependencies
pnpm install

# Local dev server
pnpm dev

# Build static output to ./dist
pnpm build

# Deploy to pb.swoo.cc via Cloudflare Workers Static Assets
pnpm dlx wrangler deploy --config wrangler.jsonc
```
