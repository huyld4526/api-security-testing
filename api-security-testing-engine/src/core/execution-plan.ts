import type { ExecutionPlan } from "../shared/execution-policy.types.js";
import {
  readValidatedInput, type InputIntegrationContext, type InputIntegrationResult,
} from "../engines/newman/input-integration.validator.js";

export type ExecutionPlanResult =
  | { valid: true; plan: ExecutionPlan }
  | Extract<InputIntegrationResult, { valid: false }>;

// Chỉ nhận diện bản gốc trong tiến trình. Bản sao JSON và dữ liệu tự khai
// không có bằng chứng xuất xứ. Không dùng phép kiểm tra này để cấp quyền chạy.
const issued = new WeakSet<object>();
const routeOnlyPlans = new WeakSet<object>();

export function isExecutionPlan(value: unknown): value is ExecutionPlan {
  return typeof value === "object" && value !== null && issued.has(value);
}

// Hai plan có cùng tuyến vẫn có thể đến từ hai lô khác nhau về payload.
export function isRouteOnlyPlan(value: unknown): value is ExecutionPlan {
  return isExecutionPlan(value) && routeOnlyPlans.has(value);
}

export async function createExecutionPlan(
  input: unknown,
  context: InputIntegrationContext,
): Promise<ExecutionPlanResult> {
  try {
    const result = await readValidatedInput(input, context);
    if (!result.valid) return result;

    // Policy đã tách khỏi context và khớp toàn bộ bản duyệt. Chỉ đóng băng
    // các bản sao nội bộ, không giữ Collection, Environment, header hay body.
    const { policy, requests } = result;
    for (const route of policy.scope.routes) Object.freeze(route);
    Object.freeze(policy.scope.routes);
    Object.freeze(policy.scope);
    Object.freeze(policy.limits);
    Object.freeze(policy);

    // GĐ 10.5 đã loại cả dấu '?' rỗng. Không phân giải lại URL hoặc chọn
    // profile Docker. Giữ cả những lần lặp của cùng một route theo thứ tự.
    const planned = requests.map(({ method, target, path }, index) =>
      Object.freeze({ index, method, origin: target.baseUrl, path, query: "" as const }));
    const plan: ExecutionPlan = Object.freeze({ policy, requests: Object.freeze(planned) });
    issued.add(plan);
    if (result.routeOnly) routeOnlyPlans.add(plan);
    return { valid: true, plan };
  } catch {
    return { valid: false, code: "UNAVAILABLE" };
  }
}
