# Contributing to FlutterDock

Contributions are welcome! Here is how to run the project locally and verify changes.

## Local Development

```bash
npm install
npm run dev
```

- Frontend runs on Vite (`http://localhost:5173`) and proxies `/api` requests to the Node/Express backend (`http://127.0.0.1:4321`).

## Verification Before Opening a PR

Run TypeScript typechecking and the production build:

```bash
npx tsc --noEmit
npm run build
npm start
```

## Ideas for Contributions

- Additional platform config parsers or monorepo tooling detection
- Additional IDE launchers in `server/editors.ts`
- Real-world testing reports on macOS and Windows
