import { staticInput } from "../fixtures/static-input.js";
import { defaultScope } from "../../src/security/scope.config.js";
import { validateCollection } from "../../src/engines/newman/collection.validator.js";

const { collection, environment } = staticInput();
const result = validateCollection(collection, environment, defaultScope);

// Chỉ in số đếm. Thiếu request cũng khiến bài preflight thất bại.
console.log("Total Requests:", result.totalRequests);
console.log("Allowed Requests:", result.allowedRequests);
console.log("Blocked Requests:", result.blockedRequests);
const passed = result.allowed && result.totalRequests === 49 &&
  result.allowedRequests === 49 && result.blockedRequests === 0;
console.log("Final Result:", passed ? "PREFLIGHT PASSED" : "BLOCKED");
if (!passed) process.exitCode = 1;
