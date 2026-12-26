import { dockerProject } from "./isolation/docker-project.js";
import { verifyLabConfig } from "./security/lab-receiver.js";
import { labDiagnostic, LabError, openLocalApproval } from "./security/local-approval.js";
import { runLocalLabV2 } from "./core/runtime-session.js";
import { RunnerError } from "./engines/newman/newman.types.js";

// CLI ngoài API. Lệnh check không tạo phiên Docker hoặc tiêu thụ vé.
try {
  if (process.argv.length !== 3) throw new Error();
  if (process.argv[2] === "config") {
    await verifyLabConfig(dockerProject("runtime-lab")).catch(() => { throw new LabError("LAB_CONFIG"); });
    console.log("LAB_CONFIG_VALID");
  } else if (process.argv[2] === "check") {
    await openLocalApproval();
    console.log("APPROVAL_AND_PLAN_VALID");
  } else if (process.argv[2] === "run") {
    console.log(JSON.stringify(await runLocalLabV2()));
  } else throw new Error();
} catch (e) {
  console.error(e instanceof RunnerError && e.code === "CLEANUP_FAILED"
    ? "CLEANUP_FAILED" : labDiagnostic(e));
  process.exitCode = 1;
}
