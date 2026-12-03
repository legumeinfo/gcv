# GCV Integration Tests (Playwright)

Browser tests drive the app against a real backend and check the rendered views and WebMCP reports.

```bash
npm run test:e2e          # headless (Chromium)
npm run test:e2e:ui       # interactive
npm run test:e2e:headed
npm run test:e2e:report
```

`playwright.config.ts` auto-starts `ng serve` (`npm start`, `:4200`); `webServer` reuses an existing dev server locally. Chromium only (Firefox/WebKit commented). Config `config.json` points the microservices at `http://localhost/gcv/microservices/{svc}/grpc-web`, so **a local GCV microservices stack must be running**. Tests query `Glyma.09G134900` (soybean), which the standard dataset provides; the multi-cluster tests add `Glyma.12G040000` for a second cluster.

## Guiding principle: catch _silent wrong biology_

The dangerous regressions here aren't crashes — they're a clean render of inaccurate biology (wrong homology color, a dropped inversion, a region at the wrong locus). Every pixel is a biological claim; these tests assert those claims. Tier 1 (highest weight) is complete:

| Test (file)                      | Biological claim                                                                                  | Silent failure caught                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| family color consistency (micro) | same family → same color; distinct families → distinct colors; genes match the legend             | false (non-)homology; a divergent color scale           |
| gene orientation (micro)         | reverse-oriented genes are drawn reversed (glyph `rotate(±90)` = `strand × alignmentOrientation`) | inversions flattened to forward                         |
| block orientation (macro)        | inverted synteny blocks marked `data-orientation="-"`                                             | inversions between chromosomes vanishing                |
| track interval (micro)           | label `<chr>:<start>-<stop>` well-formed, ordered, matches `data-extent`                          | a region mislabeled to the wrong locus                  |
| block bounds (macro)             | block loci well-formed; reference-locus within the chromosome span                                | a region drawn at the wrong coordinate / off-chromosome |
| viewport drag (macro)            | dragging onto Gm17's block yields the expected micro-tracks                                       | the macro→micro selection pipeline                      |
| track selection (multi-cluster)  | a track's name and plot links open that track, in every cluster's viewer                          | another cluster's track shown in its place              |
| legend fit (layout)              | the legend column fits its widest entry and keeps the user's splitter position                    | legends clipped, or wasted width taken from the viewers |

`macro-synteny-viewer.spec.ts`, `micro-synteny-viewer.spec.ts`, `micro-plot-viewer.spec.ts`, `micro-multi-cluster.spec.ts`, `legend-fit.spec.ts`. Roadmap (Tier 2, deep-link reproducibility, param→URL) tracked in project memory.

## Federated portal

The federation suite runs against a deployed local portal with the `local-glycine`,
`local-lis` and `local-lis-fam3` datasets. From the GCV checkout, run:

```bash
GCV_FEDERATION_URL=http://localhost:18080 npm run test:e2e -- federation.spec.ts
```

It compares the same Wm82 query with and without its LIS copy, opens the
same gene from two family bases, and interrupts one browser request to check
partial search coverage. It checks the reported scores, loci, alignments and
source identities without pinning the number of hits in a particular dump.
The suite is skipped unless `GCV_FEDERATION_URL` is set.

Two cases document outstanding WebMCP regressions. One compares an alignment
requested while gene records are delayed with the final alignment. The other
checks the cluster's excluded sources in a TSV downloaded from a ready view.
Both mark only the final comparison as an expected failure. An unexpected pass
flags the case for promotion to a passing regression test.

## Conventions

- **Anchor on semantic `data-*` hooks, not position.** Viewers emit `data-chromosome`, `data-gene`, `data-family`, `data-micro-track`, `data-macro-track`, `data-locus`, `data-reference-locus`, `data-orientation`, `data-extent`. Never CSS `:nth-child` (counts axis/label siblings; breaks on reorder).
- **Assert invariants, not the dataset's numbers,** so tests survive data changes. (The one exception — the drag test's hardcoded intervals — is inherently dataset-coupled.)
- **Mutation-verify new assertions:** perturb the live DOM to violate the invariant and confirm the check fires. A green test that stays green under corruption is worthless.
- **Wait for the settled view.** The micro pipeline draws genes before their coordinates and strands load (placeholder `0:0` extents, every glyph forward), adds tracks as searches finish, and redraws when the layout resizes it. `waitForSettledMicroView` (`playwright/utils/settled.ts`) waits for all of that before a test reads or clicks the micro view. Macro block groups render a pass after `.viewport` — wait on `gcv-macro g[data-locus]`. Prefer auto-waiting locators over bare `page.evaluate`. Stress-run the full suite (~10×) to surface parallel-load flakes.
- **`playwright/utils/drag.ts`** — `d3Drag` fires the native `mousedown → mousemove×N → mouseup` sequence D3 drag needs (Playwright's `dragTo` doesn't).
