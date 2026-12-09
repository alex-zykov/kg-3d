# AGENTS.md

pnpm monorepo. Library `packages/kg-3d`, demo `apps/sample`.

## Rules
- Core library is plain Three.js + TypeScript. No React, no DOM framework, no theme. `three` is a peerDependency.
- Lib emits raw events and exposes view methods; UX decisions (what to dim, sidebars) live in the app.
- TypeScript strict. No `any` in public API. Public types exported from `src/index.ts`.
- Build with tsup (ESM + CJS + d.ts). Tests with Vitest for data and layout logic.
- Every Three.js object the lib creates is disposed in `destroy()`.
- Render on demand: no continuous render loop when nothing changes.
- Sample theme and copy must not mention any brand name.
- Commands: `pnpm install`, `pnpm test`, `pnpm build`, `pnpm dev`. Run test + build before finishing.
