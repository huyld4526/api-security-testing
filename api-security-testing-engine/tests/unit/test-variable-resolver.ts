import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildVariableMap,
  hasUnresolvedVariables,
  MAX_RESOLVED_BYTES,
  resolveVariables,
} from "../../src/engines/newman/variable-resolver.js";

const collection = [{ key: "base", value: "collection" }];
const environment = [{ key: "base", value: "environment" }];

test("TC-VR-01 Không có nguồn biến", () => {
  assert.equal(buildVariableMap().size, 0);
  assert.equal(resolveVariables("plain", new Map()), "plain");
});

test("TC-VR-02 Biến collection, khoảng trắng và lặp lại", () => {
  const map = buildVariableMap(collection);
  assert.equal(resolveVariables("{{ base }}/{{base}}", map), "collection/collection");
});

test("TC-VR-03 Environment ưu tiên hơn collection", () => {
  const map = buildVariableMap(collection, environment);
  assert.equal(resolveVariables("{{base}}", map), "environment");
  assert.equal(collection[0].value, "collection");
});

test("TC-VR-04 Bỏ qua cả enabled false và disabled true", () => {
  const map = buildVariableMap(collection, [
    { ...environment[0], enabled: false },
    { ...environment[0], disabled: true },
  ]);
  assert.equal(map.get("base"), "collection");
});

test("TC-VR-05 Giá trị bật cuối cùng trong cùng nguồn", () => {
  const map = buildVariableMap([...collection, ...environment]);
  assert.equal(map.get("base"), "environment");
});

test("TC-VR-06 Không bỏ qua 0, false và chuỗi rỗng", () => {
  const map = buildVariableMap([
    { key: "a", value: 0 },
    { key: "b", value: false },
    { key: "c", value: "" },
  ]);
  assert.equal(resolveVariables("{{a}}/{{b}}/{{c}}", map), "0/false/");
});

test("TC-VR-07 Không tạo biến null, undefined hoặc tên trống", () => {
  assert.equal(buildVariableMap([
    { key: "a", value: null },
    { key: "b", value: undefined },
    { key: " ", value: "unused" },
  ]).size, 0);
});

test("TC-VR-08 Biến thiếu còn nguyên, phân biệt chữ hoa", () => {
  const result = resolveVariables("{{base}}/{{Base}}", buildVariableMap(collection));
  assert.equal(result, "collection/{{Base}}");
  assert(hasUnresolvedVariables(result));
  assert(!hasUnresolvedVariables("resolved"));
});

test("TC-VR-09 Không thực thi biến động", () => {
  const map = new Map([["$guid", "ignored"]]);
  assert.equal(resolveVariables("{{$guid}}", map), "{{$guid}}");
});

test("TC-VR-10 Tham chiếu lồng không tự mở rộng thêm", () => {
  const map = new Map([["a", "{{b}}"], ["b", "final"]]);
  assert.equal(resolveVariables("{{a}}", map), "{{b}}");
});

test("TC-VR-11 Tham chiếu vòng không gây đệ quy", () => {
  const map = new Map([["a", "{{b}}"], ["b", "{{a}}"]]);
  assert(hasUnresolvedVariables(resolveVariables("{{a}}", map)));
});

test("TC-VR-12 Phát hiện placeholder lỗi", () => {
  for (const value of ["{{}}", "{{ }}", "{{a", "a}}", "{{{a}}}"]) {
    assert(hasUnresolvedVariables(resolveVariables(value, new Map())));
  }
});

test("TC-VR-13 Không ép object, array thành chuỗi hoặc dùng nhầm biến cũ", () => {
  for (const value of [{}, ["text"]]) {
    const map = buildVariableMap(collection, [{ key: "base", value }]);
    assert(!map.has("base"));
  }
});

test("TC-VR-14 Giới hạn kích thước khi lặp biến UTF-8", () => {
  const map = new Map([["x", "é".repeat(MAX_RESOLVED_BYTES / 2)]]);
  assert.equal(Buffer.byteLength(resolveVariables("{{x}}", map)), MAX_RESOLVED_BYTES);
  assert(hasUnresolvedVariables(resolveVariables("{{x}}{{x}}", map)));
});
