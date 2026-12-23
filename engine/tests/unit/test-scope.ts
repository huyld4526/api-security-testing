import { validateScope } from "../../src/validators/scope.validator.js";
import { defaultScope } from "../../src/config/scope.config.js";

const testCases = [
  {
    name: "Valid API",
    url: "http://127.0.0.1:30080/identity/api/auth/login",
    method: "POST",
    expected: true,
  },
  {
    name: "Valid Workshop API",
    url: "http://127.0.0.1:30080/workshop/api/shop/products",
    method: "GET",
    expected: true,
  },
  {
    name: "Invalid Port",
    url: "http://127.0.0.1:8080/api/users",
    method: "GET",
    expected: false,
  },
  {
    name: "Invalid Host",
    url: "https://example.com/api/users",
    method: "GET",
    expected: false,
  },
  {
    name: "Invalid Method",
    url: "http://127.0.0.1:30080/identity/api/auth/login",
    method: "TRACE",
    expected: false,
  },
  {
    name: "Invalid Path",
    url: "http://127.0.0.1:30080/private/data",
    method: "GET",
    expected: false,
  },
  {
    name: "Invalid URL",
    url: "invalid-url",
    method: "GET",
    expected: false,
  },
  {
    name: "Invalid Protocol",
    url: "ftp://127.0.0.1:30080/identity/api",
    method: "GET",
    expected: false,
  },
];

let passed = 0;
let failed = 0;

for (const testCase of testCases) {
  const result = validateScope(testCase.url, testCase.method, defaultScope);

  const success = result.allowed === testCase.expected;

  if (success) {
    passed++;
  } else {
    failed++;
  }

  console.log("----------------------------");
  console.log("Test:", testCase.name);
  console.log("Allowed:", result.allowed);
  console.log("Reason:", result.reason);
  console.log("Result:", success ? "PASS" : "FAIL");
}

console.log("============================");
console.log("Total:", testCases.length);
console.log("Passed:", passed);
console.log("Failed:", failed);

if (failed > 0) {
  process.exitCode = 1;
}
