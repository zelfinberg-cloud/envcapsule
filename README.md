# EnvCapsule

[![CI](https://github.com/zelfinberg-cloud/envcapsule/actions/workflows/ci.yml/badge.svg)](https://github.com/zelfinberg-cloud/envcapsule/actions/workflows/ci.yml)
[![Security](https://github.com/zelfinberg-cloud/envcapsule/actions/workflows/security.yml/badge.svg)](https://github.com/zelfinberg-cloud/envcapsule/actions/workflows/security.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
![Node 22+](https://img.shields.io/badge/node-%E2%89%A522.13-339933)

**Portable, signed workspace capsules for AI agents.** Your agent's sandbox will die (timeouts, preemption, quotas), and you can't move a half-finished task from E2B to Modal to a laptop container to CI. EnvCapsule checkpoints the workspace into a content-addressed, Ed25519-signed bundle you can verify offline and restore anywhere.

**Create → Checkpoint → Export → Restore → Resume**

A capsule holds:

- **Workspace files** as 64 KB content-addressed chunks, deduplicated across files and checkpoints
- **An environment manifest**: runtime versions, lockfile hashes, and environment variable **names only**. Secret values are never read. `.env`, `*.pem`, `*.key` and similar files are skipped and listed as redacted
- **Task / agent state** (any JSON: transcript, plan cursor)
- **An ordered command log**
- **A resume plan**: setup commands plus an entrypoint

> **Honest scope:** EnvCapsule does **not** migrate live processes. RAM, open sockets and kernel state are not captured, because different kernels, OS versions and CPU architectures make that impractical. It restores **workspace state plus a resume plan**.

![Capsule detail: checkpoint timeline, provider handoff and diff viewer](artifacts/capsule.png)

## Quickstart

```bash
npm i -g envcapsule            # or: npx envcapsule <command>

envcapsule init --setup "pnpm install --frozen-lockfile" --entrypoint "pnpm test"
envcapsule log --exit 1 -- pnpm test          # optional: record commands in the ordered log
envcapsule checkpoint -m "reproduced the bug"
# ...agent keeps working...
envcapsule checkpoint -m "parser rewritten"
envcapsule diff --lines                        # what changed between the last two checkpoints
envcapsule export atlas.capsule                # one deterministic file

# the sandbox died. anywhere else:
envcapsule verify atlas.capsule                # offline: tar, hashes, signatures, parent links, every chunk
envcapsule restore atlas.capsule ./atlas       # verifies first; target must be empty
cd atlas && envcapsule resume                  # environment checks, secrets to supply, setup + entrypoint
envcapsule resume --run --yes                  # actually run them (opt-in)
```

The packages are npm-ready at 0.1.0 (`envcapsule`, `@envcapsule/core`) but **not yet published**. Until then, clone and build:

```bash
git clone https://github.com/zelfinberg-cloud/envcapsule && cd envcapsule
pnpm install && pnpm build
node packages/cli/dist/index.js --help
bash scripts/demo-cli.sh                       # full offline round trip, including a tamper check
```

### Library

```ts
import { createCheckpoint, buildEnvManifest, exportBundle, verifyBundle, MemoryChunkStore, generateKeyPair } from "@envcapsule/core";
import { checkpointWorkspace, restoreBundle } from "@envcapsule/core/node"; // filesystem helpers
```

The main entry is browser-safe (the web verifier runs it client-side). `@envcapsule/core/node` adds the filesystem layer.

### GitHub Action

Checkpoint a workspace at the end of a job and upload the `.capsule` as an artifact, so a failed agent run can be resumed locally:

```yaml
- uses: zelfinberg-cloud/envcapsule/packages/action@v0.1.0
  with:
    path: .
    name: agent-workspace
  env:
    ENVCAPSULE_SIGNING_KEY: ${{ secrets.ENVCAPSULE_SIGNING_KEY }}   # optional; otherwise an ephemeral key is used
```

Outputs: `capsule-path`, `checkpoint-hash`, `files`.

## How it works

| Piece | Format |
|---|---|
| Checkpoint | `envcapsule.checkpoint.v1` JSON, canonicalized with **RFC 8785 (JCS)** |
| Checkpoint hash | SHA-256 over JCS of the checkpoint without its signature |
| Chain | each checkpoint carries `parent` = previous checkpoint hash and `seq` |
| Signature | **Ed25519** over `"envcapsule.checkpoint.v1\n" ‖ JCS(checkpoint)`; `key_id = ed25519:` + first 16 hex of SHA-256(public key) |
| Files | sorted entries with path, mode (0644/0755), size, SHA-256 and ordered chunk hashes |
| Chunks | fixed 64 KiB, stored once by SHA-256 (`.envcapsule/chunks/ab/abcd…`) |
| Bundle | deterministic ustar (`capsule.json` index, `checkpoints/000001.json`, `chunks/<sha256>`), mtime 0 |

Verification checks the archive structure, the index, every signature, every parent link, path safety (no absolute paths, `..`, or `.envcapsule/`), every chunk hash and every whole-file hash. Restore refuses to run unless verification passes and the destination is empty. A restored workspace gets its **own** signing key, so a handoff chain shows which provider signed which checkpoint. Pin trusted signers with `--trust ed25519:…`.

## Web app

A self-hosted dashboard (Next.js 16, React 19, Tailwind 4) with simulated sample capsules:

- **Capsules**: dashboard with dedupe and handoff stats
- **Capsule detail**: checkpoint timeline, line-level file diff viewer, environment manifest, resume plan, task state and command log
- **Verify**: drop a `.capsule`. Verification runs entirely in the browser, and you can flip one byte to watch it fail
- **Settings & billing**: Paddle (merchant of record) plans at $0 / $49 / $149 / $399. Checkout returns **503** until `PADDLE_API_KEY` and the price ids are set. The webhook checks HMAC-SHA256 with a timestamp tolerance and is idempotent

```bash
pnpm build && pnpm start   # http://localhost:3600
```

All demo data (Atlas Ledger, Nimbus, Harbor) is **fictional and labeled as simulated**. No real sandbox or provider is contacted. Security: per-request CSP nonce, no third-party origins, strict JSON parsing, same-origin checks and rate limits on writes.

| | |
|---|---|
| ![Landing](artifacts/landing.png) | ![Capsules](artifacts/capsules.png) |
| ![Verify](artifacts/verify.png) | ![Settings](artifacts/settings.png) |

A 40-second demo video (`envcapsule-demo.mp4`) is attached to the [v0.1.0 release](https://github.com/zelfinberg-cloud/envcapsule/releases/tag/v0.1.0).

## Limitations

- **No live process, memory or socket migration.** Resume restarts from files and the plan.
- **Dependencies are rebuilt, not shipped.** `node_modules`, virtualenvs and caches are ignored. Lockfile hashes plus the setup commands rebuild them, and versions can still drift if your setup isn't frozen.
- **Symlinks are skipped** (and reported). Only 0644/0755 modes are kept, and no owners, xattrs or empty directories.
- **Fixed-size chunking.** An insertion near the start of a big file changes later chunks. Content-defined chunking is on the roadmap.
- **Signatures prove integrity, not identity,** until you pin key ids. The Action uses an ephemeral key unless you provide `ENVCAPSULE_SIGNING_KEY`.
- **Secret detection is name- and filename-based.** A secret pasted into an ordinary source file will be captured like any other file. Add patterns to `ignore` in `.envcapsule/config.json`.
- `resume --run` executes commands recorded in the capsule. Only run it for capsules whose signer you trust.
- Whole capsules are held in memory during export and verify (fine for source workspaces, not for multi-GB datasets).

## Development

```bash
pnpm install && pnpm build && pnpm typecheck
pnpm test          # vitest: core, CLI, action, web API
pnpm test:e2e      # Playwright (port 3601), writes retina screenshots to artifacts/
pnpm audit         # 0 known vulnerabilities at release
```

To record the demo: `pnpm start`, then `node apps/web/record-demo.mjs`, then convert the WebM with `ffmpeg -c:v libx264 -pix_fmt yuv420p -movflags +faststart`.

## License

Apache-2.0 © Zelfinberg Studios
