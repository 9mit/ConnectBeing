# ConnectBeing

Couples sanctuary platform on Next.js 15 + React 18 + Supabase + Postgres (Drizzle) + Upstash Redis + WebRTC.

A cinematic, privacy-first private space built exclusively for two.

## Features & Highlights

- **🔒 Zero-Knowledge End-to-End Encryption**: Direct messages encrypted with ECDH P-256 and AES-GCM-256.
- **🍿 Virtual Theater (Together)**: Synchronized 4K streaming rooms, shared reactions, and drift-corrected playback.
- **📍 Real-Time Presence & Distance**: Privacy-preserving distance sync and one-tap emotional vibes.
- **📸 Memory Vault & Time Capsules**: Chronological photo timeline and date-locked digital love letters.
- **✨ Relationship Intelligence Engine (RIE)**: On-device synergy analytics, daily quizzes, and archetype tracking.
- **🐹 Digital Spirit Companion**: Shared companion that thrives as you check in and build rituals together.

## Quick Start & Scripts

```bash
# Install dependencies
npm ci

# Copy .env.example to .env.local and supply your project's configuration.
# Never commit .env.local.

# Run local development server
npm run dev

# Run TypeScript static typechecker
npm run typecheck

# Run ESLint quality checks
npm run lint

# Run type checking and strict linting together
npm run check

# Build production bundle
npm run build

# Run database migrations
npm run db:migrate

# Read-only live schema check
npm run db:check
```

Migrations 0012–0014 were applied to the configured Supabase project. Other environments must receive the schema changes before starting this version. Keep the SQL migrations, snapshots, and journal in `drizzle/`: they are required for schema history and future deployments.

For a previously provisioned database with an empty ledger, review the targeted `npm run db:apply-audit` plan instead of replaying baseline migrations blindly. That command only lists the plan; `npm run db:apply-audit -- --apply` applies migrations 0012–0014 transactionally and records their checksums. These add session revocation, webhook ordering, a chat cursor index, realtime authorization, matchmaking RLS, and the explicit shared-data deletion marker. Run `npm run db:check` afterward. No historical shared-data deletions are backfilled.

## Security & Architecture Notes

- **Zero-Knowledge Chat**: Couple text messages use `e2ee:v2:` envelopes, with legacy `e2ee:v1:` decryption support. Matchmaking and system messages have separate storage contracts.
- **Cryptographic Keys**: ECDH P-256 keys are generated in the browser and stored in IndexedDB; passphrase-protected recovery packages are encrypted before upload.
- **Weekly Couple Gate**: Rotating Base32 codes hashed with SHA-256 in PostgreSQL.
- **Deterministic RIE**: Relationship insights calculated locally with zero external LLM training on private conversations.
