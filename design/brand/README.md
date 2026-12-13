# Lemma brand assets

Lem is the pixelated L in the first pose of [the motion study](lemma-concepts/lem-look.html). His four legs overlap in pairs at rest. The body and feet always share one colour. His two white eyes are taller than they are wide.

## Sources

- `generate.mjs` defines the production silhouette, feet, eyes and palette. The old `coma-mascot-source.svg` remains a historical reference.
- `packages/tokens/src/mascot.ts` carries the generated geometry to the web and native clients. A source pixel equals 12 drawing units. The regular stance is 34 × 33 pixels. Feet widen by one pixel below 48 px.
- `apps/mobile/src/ui/splashWalk.ts` separates each pair during a step. The native splash and animated overlay share the resting pose.
- `apps/web/public/favicon.svg` follows the browser colour scheme. The web client uses `--coma-mascot-*` from `packages/tokens/src/theme.css`. Lem is #174586 in light mode and #86AFF0 in dark mode.
- The generated PNGs cover native icons and splash screens, the Android notification mask, web notifications and the Apple touch icon.
- [Landing prototype](../prototypes/lemma/index.html) contains the interactive demo. The original landing remains available for the existing deployment.

## Rebuilding

```sh
node design/brand/generate.mjs
node design/brand/generate.mjs sources
```

The first command builds every asset. The second generates only text outputs and also runs as part of `pnpm generate`. Commit the regenerated assets together with changes to the generator.
