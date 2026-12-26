import { staticInput, useCrApi } from "../fixtures/static-input.js";

import { validateInput } from "../../src/engines/newman/input.validator.js";

import { defaultScope } from "../../src/security/scope.config.js";

// 1. Dữ liệu đầu vào hợp lệ
const validInput = {
  collection: {
    info: {
      name: "Test Collection",
    },
    item: [
      {
        name: "Get Users",
        request: {
          method: "GET",
          url: "{{url}}/identity/api/users",
        },
      },
    ],
  },

  environment: {
    name: "Test Environment",
    values: [
      {
        key: "url",
        value: "http://127.0.0.1:30080",
        enabled: true,
      },
    ],
  },

  scope: defaultScope,
};

// 2. Định nghĩa kiểu Test Case
interface TestCase {
  id: string;
  name: string;
  input: unknown;
  expected: boolean;
}

// 3. Danh sách Test Case
const testCases: TestCase[] = [
  {
    id: "TC-IV-01",
    name: "Valid Input",
    input: validInput,
    expected: true,
  },
  {
    id: "TC-IV-02",
    name: "Missing Collection",
    input: {
      ...validInput,
      collection: undefined,
    },
    expected: false,
  },
  {
    id: "TC-IV-03",
    name: "Missing Collection Name",
    input: {
      ...validInput,
      collection: {
        ...validInput.collection,
        info: {},
      },
    },
    expected: false,
  },
  {
    id: "TC-IV-04",
    name: "Invalid Item Structure",
    input: {
      ...validInput,
      collection: {
        ...validInput.collection,
        item: "abc",
      },
    },
    expected: false,
  },
  {
    id: "TC-IV-05",
    name: "Missing Request URL",
    input: {
      ...validInput,
      collection: {
        ...validInput.collection,
        item: [
          {
            name: "Invalid Request",
            request: {
              method: "GET",
            },
          },
        ],
      },
    },
    expected: false,
  },
  {
    id: "TC-IV-06",
    name: "Missing Request Method",
    input: {
      ...validInput,
      collection: {
        ...validInput.collection,
        item: [
          {
            name: "Invalid Request",
            request: {
              url: "{{url}}/identity/api/users",
            },
          },
        ],
      },
    },
    expected: false,
  },
  {
    id: "TC-IV-07",
    name: "Invalid Environment",
    input: {
      ...validInput,
      environment: {
        values: "abc",
      },
    },
    expected: false,
  },
  {
    id: "TC-IV-08",
    name: "Missing Variable Key",
    input: {
      ...validInput,
      environment: {
        values: [
          {
            value: "http://127.0.0.1:30080",
          },
        ],
      },
    },
    expected: false,
  },
  {
    id: "TC-IV-09",
    name: "Missing Allowed Origins",
    input: {
      ...validInput,
      scope: {
        ...defaultScope,
        allowedOrigins: [],
      },
    },
    expected: false,
  },
  {
    id: "TC-IV-10",
    name: "Invalid Origin Format",
    input: {
      ...validInput,
      scope: {
        ...defaultScope,
        allowedOrigins: ["invalid-url"],
      },
    },
    expected: false,
  },
  {
    id: "TC-IV-11",
    name: "Unsupported Method",
    input: {
      ...validInput,
      scope: {
        ...defaultScope,
        allowedMethods: ["INVALID"],
      },
    },
    expected: false,
  },
  {
    id: "TC-IV-12",
    name: "Invalid Path Format",
    input: {
      ...validInput,
      scope: {
        ...defaultScope,
        allowedPaths: ["identity/api"],
      },
    },
    expected: false,
  },
];

// 4. Chỉ dùng dữ liệu cục bộ khi chỉ định --crapi.
testCases.push({
  id: "TC-IV-13",
  name: useCrApi ? "Local crAPI Input" : "Synthetic Input",
  input: { ...staticInput(), scope: defaultScope },
  expected: true,
});

// 5. Thực hiện kiểm thử
let passed = 0;
let failed = 0;

for (const testCase of testCases) {
  const result = validateInput(testCase.input);

  const isPassed = result.valid === testCase.expected;

  if (isPassed) {
    passed++;
  } else {
    failed++;
  }

  console.log("----------------------------");
  console.log("ID:", testCase.id);
  console.log("Test:", testCase.name);
  console.log("Expected:", testCase.expected);
  console.log("Actual:", result.valid);

  console.log("Result:", isPassed ? "PASS" : "FAIL");
}

// 6. Tổng hợp kết quả
console.log("============================");
console.log("INPUT VALIDATOR TEST SUMMARY");
console.log("============================");

console.log("Total:", testCases.length);
console.log("Passed:", passed);
console.log("Failed:", failed);

if (failed > 0) {
  process.exitCode = 1;
}
