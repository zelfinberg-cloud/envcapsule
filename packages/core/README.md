# @envcapsule/core

Core library for [EnvCapsule](https://github.com/zelfinberg-cloud/envcapsule): content-addressed, Ed25519-signed checkpoints of AI-agent workspaces (RFC 8785 JCS + SHA-256), with incremental checkpoints, diffs, deterministic `.capsule` bundles, offline verification and resume plans.

```ts
import { createCheckpoint, verifyBundle } from "@envcapsule/core";        // browser-safe
import { checkpointWorkspace, restoreBundle } from "@envcapsule/core/node"; // filesystem
```

It does not migrate processes or memory: it restores workspace files plus a resume plan. Apache-2.0.
