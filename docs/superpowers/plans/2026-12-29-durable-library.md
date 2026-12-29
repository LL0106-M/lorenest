# Durable library and import workflow

Approved continuation: prioritize reliable extraction, background jobs and reliable storage. Use existing Node backend, SQLite on this computer, no cloud deployment or account synchronization.

- [x] Add SQLite records, transactional per-record compare-and-swap edits, additive idempotent browser migration, persisted job records and restart recovery. Test disk reopen, conflicts, deletion, migration and invalid payloads.
- [x] Add single-worker extraction / analysis checkpoints, bounded retries, cancellation, per-source subscriptions every 15 minutes while service runs. Test restart, AI failure retaining source, stale edits and blocked requests.
- [x] Add same-origin library/job APIs and wire server lifecycle. Persist accepted uploads before acknowledging submission.
- [x] Switch frontend to backend persistence, add migration/backup controls, task list/retry/cancel and polling that never clobbers open editors. Preserve original localStorage untouched.
- [x] Tighten parsing status/error classification and add representative fixtures. Respect existing network restrictions; never bypass verification/login blocks.
- [x] Run full tests, typecheck, browser migration/edit/reload checks and controlled restart verification. Document limits and final evidence.

Design: records(kind,id,data) plus jobs and migration receipts in SQLite WAL with synchronous FULL. HTTP mutations carry before/after per record, checked atomically. Browser edits use the snapshot from editor opening. Job phases persist before next network call. Reads and remote sources stay inside existing safe-fetch boundary. A process must remain running for work to continue. Backup on startup captures previous DB with VACUUM INTO; JSON export/restore merges without deleting current records.


Validation (2026-12-29): full suite passed 180 tests across 18 files. Three additional persistence/recovery/retry tests were added afterward; targeted store + queue run passed all 15 tests. Final npm run typecheck passed. Browser acceptance migrated 3 collections and 1 note, retained original localStorage, completed a synthetic AI import while the browser was away, verified edit persistence and data after server restart, and removed only synthetic acceptance records/jobs. Final live counts: 3 items, 1 note, 0 jobs.

Limits: local service must remain running; no cloud sync, platform account/favorites sync, video transcription or long-document chunking. External platform fetching remains subject to existing network/login restrictions; parser fixtures do not establish live platform success. See docs/import-guide.md for backup and recovery instructions.
