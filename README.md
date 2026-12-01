# Stillnote — secure notes UI prototype

A small React workspace for viewing and editing notes, built for the Day 5 state and component design exercise. It demonstrates an encrypted-body data flow, simulated access roles, and explicit loading, empty and error states. It requires Node.js 22.12+, 24+, or 26+ for the test tooling.

## Run it

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Use **Simulate error** and **Try again** to explore the error state; search for a nonexistent title for the empty state; select **Reading list** in Shared to see viewer-only access. The lock button hides the view, and **Open demo workspace** reopens it. All data resets on refresh.

```bash
npm test
npm run build
```

The [verification record](evidence/verification.txt) includes test/build output and the browser interactions checked on 2026-11-30.

## Components and state ownership

```text
App (notes, request status, selection, filter, edit draft, view lock)
├── Sidebar       category selection, counts, new note and view lock
├── NoteList      search, selection, loading / empty / error + retry
│   └── StateMessage   reusable feedback for pending, empty and failed states
└── NoteEditor    displays a note or an editable draft; viewer is read-only
```

`App` owns shared state because selection, filters and edits affect multiple components. Children receive data and callbacks; the list derives its visible notes instead of maintaining a second copy. A request counter ignores stale asynchronous loads. The edit draft is separate from the saved note, and changing notes, filters or locking with unsaved edits asks before discarding them.

## Encryption and access boundary

The demo service encrypts note **bodies** with a fresh random 96-bit IV and an ephemeral, non-extractable AES-GCM key held by the page. On load, it decrypts bodies for display. A test verifies round-trip decryption and tamper rejection. Titles, categories, dates and roles are plaintext metadata. The service and key reset on page refresh; seeded example text is in the source code.

Roles (`Owner`, `Editor`, `Viewer`) are simulated; the UI disables editing for viewers and the mock service rejects viewer saves. **This is not real access control**: anyone controlling the browser can modify client code. The view lock hides React content but does not destroy the in-memory key or authenticate a user. There is no backend, durable encrypted storage, key recovery, actual sharing, or protection against malicious scripts. Do not store sensitive information here. A production system needs authenticated server-side authorization, reviewed key management and a security audit.

Example of a future API shape (illustrative, not implemented):

```http
GET /api/notes
Authorization: Bearer <session-token>

200 OK
[{ "id": "n1", "title": "A little space to think", "role": "owner",
   "ciphertext": "<base64 ciphertext+tag>", "iv": "<base64 unique IV>" }]
```

The server must authorize every request; client-side button states are only presentation. This API example deliberately shows title metadata in plaintext rather than claiming that everything is encrypted.
