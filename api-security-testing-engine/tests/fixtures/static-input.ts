import { readFileSync } from "node:fs";
import type { PostmanCollection, PostmanEnvironment } from "../../src/engines/newman/collection.types.js";

// Dữ liệu độc lập, chỉ kiểm tra schema, bảo toàn JSON và preflight.
// Không chuyển collection này hoặc bản cục bộ sang Runner.
export const useCrApi = process.argv.includes("--crapi");

function synthetic(): PostmanCollection {
  const item = Array.from({ length: 49 }, (_, index) => ({
    name: "Static " + index,
    event: [
      ...(index ? [{ listen: "prerequest", script: { exec: ["// static fixture"] } }] : []),
      { listen: "test", script: {
        exec: Array.from({ length: index < 9 ? 2 : 1 }, () => 'pm.test("fixture", function () {});'),
      } },
    ],
    request: {
      method: index % 2 ? "GET" : "POST",
      url: index ? "{{url}}/identity/api/mock/" + index : "{{url_mail}}/api/mock",
      header: [{ key: "Accept", value: "application/json" }],
      body: { mode: "raw", raw: "{}" },
    },
  }));
  return {
    info: { name: "Synthetic static validation" },
    item: [{ name: "Mock", item }],
  };
}

export function staticInput(): { collection: PostmanCollection; environment: PostmanEnvironment } {
  try {
    const collection = useCrApi
      ? JSON.parse(readFileSync("tests/collections/crAPI.normalized.json", "utf8"))
      : synthetic();
    const environment = JSON.parse(
      readFileSync("tests/environments/crAPI.postman_environment.example.json", "utf8"),
    );
    return { collection, environment };
  } catch {
    throw new Error("STATIC_FIXTURE_UNAVAILABLE");
  }
}
