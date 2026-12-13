import { readInputs, run, writeOutputs } from "./run.js";

try {
  const r = run(readInputs());
  writeOutputs(r);
  console.log("EnvCapsule: checkpoint #" + r.seq + " " + r.hash.slice(0, 12) + ", " + r.files + " file(s) -> " + r.capsulePath + " (verified)");
} catch (e) {
  console.log("::error title=EnvCapsule::" + (e instanceof Error ? e.message : String(e)));
  process.exitCode = 1;
}
