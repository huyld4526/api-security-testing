import { readFileSync, statSync } from "node:fs";
import { v2Input } from "./security/tcp-approval.js";
import { scenarioDigest } from "./engines/newman/postman-scenario.js";
import { MAX_INPUT_BYTES } from "./shared/input-limits.js";

// Operator-only aid. No grant is created or changed by computing this hash.
try {
  const path = process.argv[2];
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > MAX_INPUT_BYTES) throw new Error();
  const { projectId, targetId, targetRevision, scopeReference, collection, environment } =
    v2Input.parse(JSON.parse(readFileSync(path, "utf8")));
  process.stdout.write(scenarioDigest({ collection, environment,
    scopeReference: { projectId, targetId, targetRevision, ...scopeReference } }) + "\n");
} catch {
  console.error("INVALID_V2_INPUT");
  process.exitCode = 1;
}
