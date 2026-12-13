# envcapsule

CLI for [EnvCapsule](https://github.com/zelfinberg-cloud/envcapsule): portable, signed workspace capsules for AI agents.

```bash
envcapsule init --setup "npm ci" --entrypoint "npm test"
envcapsule checkpoint -m "step 1"
envcapsule diff --lines
envcapsule export work.capsule
envcapsule verify work.capsule
envcapsule restore work.capsule ./elsewhere
cd elsewhere && envcapsule resume
```

Secrets are never stored: env vars are recorded by name, and `.env`/key files are redacted. No process or memory migration. Apache-2.0.
