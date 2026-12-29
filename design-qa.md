# Ink reading journal — design QA

Source visual truth: C:/Users/15354/.codex/generated_images/01a2c0c1-75bc-7c03-858a-a6175775aff4/exec-4889b198-d3ba-46b5-bd5d-f73e3417ec67.png
Implementation: http://127.0.0.1:4173/
Combined comparison: http://127.0.0.1:4173/design-review.html (reference image and live app iframe, both 390 × 844 CSS pixels). Browser screenshots are inline CUA captures in this task, not separately exported files. The paired full-page capture was inspected in one image.
Viewports: 390 × 844 mobile; 1280 × 900 desktop. Reference raster is fitted to 390 × 844 maintaining aspect ratio; live iframe is exactly 390 × 844. Browser capture presentation scales both together, so native screenshot display scaling is not mistaken for layout drift.
State: library home, existing three demo collections and one note. Reference fictional cover/content and two running tasks were not inserted into the user's data. Existing provenance/demo labels remain visible.

## Comparison history
- Initial mobile: legacy theme made recent-section heading too pale and active icons white; explicit ink foreground and icon filter reset corrected this.
- Reader-to-chat check: task dock overlapped composer; dock now hides in chat and notes.
- First paired comparison: hero/chapter spacing and rows pushed useful content down; removed inherited heading-button margin, reduced mobile hero height, compacted collection rows, exposed filters on search focus.
- Final paired capture: blue ink, cream base, arched-window owl, editorial heading, reading feature, recent collection rows and bottom navigation align with the selected style. Remaining content-driven wrapping is intentional. No actionable P0/P1/P2 findings.

## Required fidelity surfaces
- Typography: serif display titles with Chinese sans-serif controls/body; visible ink contrast and clear reading hierarchy. Local system fonts used, so glyph rendering may vary by OS.
- Spacing: mobile first-screen content density corrected; desktop uses sidebar and two-column collection list. No horizontal overflow at verified sizes.
- Colors: cream #f5efe3 and ink #243352; old green/white text overrides corrected.
- Images: original generated owl-window asset, existing blue paper-bird illustration only as labeled fallback for missing source covers. Actual source covers still retained. No broken images in browser check.
- Copy: live collection titles, explicit demo markers, truthful task states and distinction between original text / AI summary / personal notes.

## Interaction and focused checks
Reader tabs (summary empty state and original text), editor entry, single-source Ori scope, next reading, search results and task-center opening tested in browser. Chat dock hidden verified. Source/reader text read in focused mobile captures. Error logs empty. Existing 24 related automated tests and final typecheck passed.
Reduced-motion rules disable animations/transitions; no device-level motion setting was changed.

## Follow-up polish
P3: system serif rendering differs by operating system; bespoke cover art varies from the concept because real source data takes precedence. This is a working application adaptation of the chosen style, not a raster reproduction of sample content.

final result: passed
