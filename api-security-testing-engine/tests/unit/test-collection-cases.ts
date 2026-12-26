import { validateCollection } from "../../src/engines/newman/collection.validator.js";

import { defaultScope } from "../../src/security/scope.config.js";

import type {
  PostmanCollection,
  PostmanEnvironment,
  PostmanItem,
} from "../../src/engines/newman/collection.types.js";

// 1. Environment giả lập
const environment: PostmanEnvironment = {
  name: "Test Environment",
  values: [
    {
      key: "url",
      value: "http://127.0.0.1:30080",
      enabled: true,
    },
  ],
};

// 2. Hàm tạo Request giả lập
function createRequest(name: string, method: string, url: string): PostmanItem {
  return {
    name,
    request: {
      method,
      url,
    },
  };
}

// 3. Hàm tạo Collection giả lập
function createCollection(
  name: string,
  items: PostmanItem[],
): PostmanCollection {
  return {
    info: {
      name,
    },
    item: items,
  };
}

// 4. Danh sách Test Case
const testCases = [
  {
    id: "TC-CV-01",
    name: "Valid Collection",
    expected: true,
    expectedTotal: 1,
    expectedBlocked: 0,
    items: [
      createRequest("Valid Request", "GET", "{{url}}/identity/api/users"),
    ],
  },
  {
    id: "TC-CV-02",
    name: "Invalid Origin",
    expected: false,
    expectedTotal: 1,
    expectedBlocked: 1,
    items: [
      createRequest(
        "Invalid Origin",
        "GET",
        "https://example.com/identity/api/users",
      ),
    ],
  },
  {
    id: "TC-CV-03",
    name: "Invalid Port",
    expected: false,
    expectedTotal: 1,
    expectedBlocked: 1,
    items: [
      createRequest(
        "Invalid Port",
        "GET",
        "http://127.0.0.1:9999/identity/api/users",
      ),
    ],
  },
  {
    id: "TC-CV-04",
    name: "Invalid Method",
    expected: false,
    expectedTotal: 1,
    expectedBlocked: 1,
    items: [
      createRequest("Invalid Method", "TRACE", "{{url}}/identity/api/users"),
    ],
  },
  {
    id: "TC-CV-05",
    name: "Invalid Path",
    expected: false,
    expectedTotal: 1,
    expectedBlocked: 1,
    items: [
      createRequest("Invalid Path", "GET", "{{url}}/outside-scope/users"),
    ],
  },
  {
    id: "TC-CV-06",
    name: "Unresolved Variables",
    expected: false,
    expectedTotal: 1,
    expectedBlocked: 1,
    items: [
      createRequest(
        "Unknown Variable",
        "GET",
        "{{unknown_url}}/identity/api/users",
      ),
    ],
  },
  {
    id: "TC-CV-07",
    name: "Empty Collection",
    expected: false,
    expectedTotal: 0,
    expectedBlocked: 0,
    items: [],
  },
  {
    id: "TC-CV-08",
    name: "Nested Folder",
    expected: true,
    expectedTotal: 1,
    expectedBlocked: 0,
    items: [
      {
        name: "Folder 1",
        item: [
          {
            name: "Folder 2",
            item: [
              createRequest(
                "Nested Request",
                "GET",
                "{{url}}/identity/api/users",
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    id: "TC-CV-09",
    name: "Mixed Collection",
    expected: false,
    expectedTotal: 2,
    expectedBlocked: 1,
    items: [
      createRequest("Valid Request", "GET", "{{url}}/identity/api/users"),
      createRequest("Invalid Request", "GET", "https://example.com/api/users"),
    ],
  },
];

// 5. Thực thi các Test Case
let passed = 0;
let failed = 0;

for (const testCase of testCases) {
  const collection = createCollection(testCase.name, testCase.items);

  const result = validateCollection(collection, environment, defaultScope);

  const isPassed =
    result.allowed === testCase.expected &&
    result.totalRequests === testCase.expectedTotal &&
    result.blockedRequests === testCase.expectedBlocked;

  if (isPassed) {
    passed++;
  } else {
    failed++;
  }

  console.log("----------------------------");
  console.log("ID:", testCase.id);
  console.log("Test:", testCase.name);
  console.log("Expected:", testCase.expected);
  console.log("Actual:", result.allowed);
  console.log("Total Requests:", result.totalRequests);
  console.log("Allowed Requests:", result.allowedRequests);
  console.log("Blocked Requests:", result.blockedRequests);

  for (const request of result.results) {
    console.log("Reason:", request.name, "-", request.reason);
  }

  console.log("Result:", isPassed ? "PASS" : "FAIL");
}

// 6. Tổng hợp kết quả
console.log("============================");
console.log("COLLECTION VALIDATOR TEST SUMMARY");
console.log("============================");
console.log("Total:", testCases.length);
console.log("Passed:", passed);
console.log("Failed:", failed);

if (failed > 0) {
  process.exitCode = 1;
}
