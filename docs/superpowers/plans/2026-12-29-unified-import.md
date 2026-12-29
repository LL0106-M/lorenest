# Unified import implementation plan

Approved scope: user requested all five import approaches together, including blog articles and covers. Preserve existing local data and connected AI.

Architecture: reuse pinned-address safe fetch; server extracts webpage/feed/file data, browser serial import queue saves each result and optionally invokes existing AI. Keep source text, generated summary and notes separate. Subscriptions refresh while this browser is open, with explicit status. Extension clips only the user-selected page into a review screen. No account-sync or access-block bypass claims.

- [x] Test URL/HTML/RSS/Atom/bookmark/Markdown/PDF parsing and hostile URLs, malformed feeds, empty content.
- [x] Add server extraction and cover endpoints with same-origin validation, size/time bounds, no secret exposure.
- [x] Add import center: batch preview, file import, RSS subscription management, sequential progress/retry and optional automatic AI.
- [x] Add cover cards, stored AI summary/tags, provenance/status and backward-compatible state.
- [x] Add unpacked browser clipper, review-before-import, instructions and truthful platform support.
- [x] Run typecheck, all tests and browser checks (desktop/mobile), document real network limitations.

Review focus: private-address redirects; active HTML; RSS excerpts mistaken for full articles; concurrent localStorage updates; network failure retaining links; interrupted AI task resumable; deleting a subscription must not delete saved articles.

## Validation outcome
159 tests / 15 files passed; TypeScript passed; production dependency audit: zero known vulnerabilities. Browser verified import dialog, blocked fetch preservation, duplicate skip, real qwen3.7-plus summary/tag persistence and deletion of the temporary acceptance item. Original three demo items retained. Real public-page extraction was blocked by current network DNS resolving to restricted addresses; no bypass was attempted. Extension implemented but cannot install it into this in-app browser; Chrome/Edge loading remains user-side. Platform account sync is not implemented.
