# Bàn giao Report Contract N5.2 · Cặp 2

Ngày 28/12/2026 · `feature/zap-engine` · nền `5f1cea4`. [Schema dùng chung](../../shared/report.ts) là nguồn định nghĩa của `ReportInput`. Hai adapter chỉ chuyển đổi dữ liệu trong bộ nhớ. Chưa nối vào đường chạy, API nhập báo cáo, PostgreSQL, Kiwi hay KPI.

## Dữ liệu và cách dùng

```mermaid
flowchart LR
  N[Newman v1/v2] --> A[adaptNewman]
  Z[ZAP MVP] --> B[adaptZap]
  C[Metadata phiên và mapping tin cậy] --> A
  C --> B
  A --> D[Kiểm tra schema và khóa trùng]
  B --> D
  D -->|Đủ bằng chứng| E[ReportInput]
  A -->|Từ chối| F[ReportAdapterError]
  B -->|Từ chối| F
  D -->|Từ chối| F
```

Mọi UUID, giờ, rule và mapping trong [đầu vào mẫu](report-examples/adapter-inputs.json) là fixture tổng hợp. Mẫu Low dùng cấu trúc và rule đã thấy trong [ZAP MVP](ZAP-API.md). Mã `99999-1` chỉ minh họa kiểm thử Informational. Không dùng fixture làm nguồn duyệt hoặc số liệu KPI.

| Đầu vào | Báo cáo kỳ vọng |
|---|---|
| Báo cáo cũ có hoặc không có `run` | [Mẫu cũ](report-examples/legacy.json) và [mẫu Portal](../../backend/examples/report.json) giữ nguyên khi parse |
| `newman` | [PASS và FAIL](report-examples/newman-pass-fail.json) từ hai assertion cùng HTTP 200 |
| `low` | [Một ALERT, LOW](report-examples/zap-low.json) |
| `informational` | [Một ALERT, INFORMATIONAL](report-examples/zap-informational.json), hai instance cùng nhóm |
| `zero` | [Phiên hoàn tất có 0 cảnh báo](report-examples/zap-zero.json), `checks: []` |
| [Lỗi thực thi](report-examples/execution-errors.json) | Adapter báo `EXECUTION_FAILED`, không có báo cáo để import |

Từ thư mục `engine/`, sau khi cài dependency theo cả hai lockfile ở gốc và Engine, có thể gọi TypeScript bằng `tsx` như sau.

```bash
node --import tsx --input-type=module <<'JS'
import { readFileSync } from "node:fs";
import { adaptNewman } from "./report-adapters/newman.ts";
import { adaptZap } from "./report-adapters/zap.ts";
const samples = JSON.parse(readFileSync("docs/report-examples/adapter-inputs.json", "utf8"));
const { newman: n, zero: z } = samples;
console.log(adaptNewman(n.response, n.context, n.mappings).checks.length);
console.log(adaptZap(z.response, z.context, z.mappings).checks.length);
JS
npm run typecheck
npm run build
npm run test:suite -- report-contract
```

Kỳ vọng hai số đếm lần lượt là 2 và 0. [Cấu hình kiểm tra](../tsconfig.tests.json) bao gồm adapter và import trực tiếp schema dùng chung. `npm run build` của Engine vẫn biên dịch `src/` như cũ. Để kiểm chứng riêng bản JavaScript của adapter, chạy từ `engine/` bằng TypeScript 7 của Engine.

```bash
npm run build -- --ignoreConfig --rootDir .. --outDir dist/report-contract \
  --strict --target es2022 --module nodenext --moduleResolution nodenext \
  --skipLibCheck --types node report-adapters/newman.ts report-adapters/zap.ts
```

## Quy tắc chuyển đổi

- **Phiên**. Bên điều phối cung cấp `target_version_id`, thời điểm bắt đầu và kết thúc thực tế theo ISO 8601 có múi giờ. Thời điểm kết thúc phải từ thời điểm bắt đầu trở đi. Lỗi thực thi, kết quả thiếu bằng chứng và trường thiếu đều chặn xuất báo cáo. Không lấy thời gian import để thay thế.
- **[Newman](../report-adapters/newman.ts)**. Cần `apiVersion`, `executionId` trùng phiên và `engine_version` đã xác nhận. Adapter gọi lại [sanitizeResult](../src/sanitizers/result.sanitizer.ts), kiểm tra `COMPLETED` và yêu cầu `MATCH` ở v2. `source_run_id` dùng `newman:` kèm executionId. Danh mục do bên gọi cung cấp phải khớp từng cặp index request/assertion bắt đầu từ 0 và đúng method. Lấy `rule_id`, template endpoint, category, severity từ danh mục. `PASSED/FAILED/SKIPPED` của assertion lần lượt thành `PASS/FAIL/SKIPPED`. Chỉ lấy `status_code` từ `scope.backendStatusCode`. `NO_TESTS` không tạo PASS.
- **[ZAP](../report-adapters/zap.ts)**. Chỉ áp dụng cho phản hồi đã lọc của MVP một GET. Bên gọi phải đối chiếu phiên, URL đã duyệt, việc xử lý traffic và cleanup trước khi cấp `source_run_id` và `verified: true`. Adapter kiểm tra phản hồi thành công, phiên bản, URL và số alert từng mức. Dùng path đã duyệt, ghép đúng `pluginId` và `alertRef` với `rule_id` và category cấu hình. Chuyển risk sang chữ hoa, giữ `INFORMATIONAL`. Mỗi nhóm alert cho một `ALERT`. Không gán HTTP, evidence hay phán quyết PASS/FAIL dựa trên việc không thấy cảnh báo.
- **Báo cáo rỗng**. Chỉ chấp nhận khi có UUID phiên bản đích, metadata phiên hợp lệ, `engine: "ZAP"`, `status: "COMPLETED"`, `verified: true` và `alert_count: 0`. JSON có cảnh báo vẫn chấp nhận định dạng đề xuất không có cờ verified. Adapter luôn yêu cầu xác nhận từ ngữ cảnh tin cậy. Cờ trong JSON là lời xác nhận của nguồn tạo báo cáo. Schema không xác thực nguồn gửi.
- **[Lỗi chuyển đổi](../report-adapters/contract.ts)**. `MISSING_MAPPING` chỉ ra index request và assertion hoặc vị trí alert. `INVALID_MAPPING` chỉ mapping sai, thiếu trường hoặc không khớp. `DUPLICATE_MAPPING` và `DUPLICATE_CHECK` ngăn nhầm lẫn với khóa của Portal, kể cả khác tên placeholder. Các lỗi metadata, số đếm, phiên, giới hạn 1.000 check hoặc thiếu assertion đều dừng toàn bộ. Bên gọi xử lý `ReportAdapterError.code` và các index, không gửi dữ liệu gốc thay báo cáo.
- `SCHEMATHESIS` chỉ là giá trị engine đã dự trù cho phiên có check. Chưa có adapter hoặc hoạt động scan mới.

## Blocker trước khi tích hợp

| Bên tiếp nhận | Việc cần làm |
|---|---|
| Cặp 1 · Frontend | [ReportUI.tsx](../../frontend/src/components/ReportUI.tsx) dòng 71 và 80 thiếu nhãn `ALERT` và `INFORMATIONAL`, gây TS2339. Cập nhật [hướng dẫn import](../../frontend/src/pages/ReportImport.tsx), hiển thị 0 cảnh báo, giữ số ALERT tách khỏi PASS/FAIL và không suy ra mức an toàn từ số 0. [Re-test](../../frontend/src/pages/Retest.tsx) hiện chỉ so sánh PASS/FAIL. Giữ trạng thái không so sánh được nếu thiếu check hoặc chỉ có ALERT. |
| Cặp 1 · Backend và PostgreSQL | [Validator](../../backend/src/reports/schema.ts) nhận mẫu mới nhưng [store](../../backend/src/reports/store.ts) chỉ lưu một phần metadata phiên. Xác minh nguồn tin cậy trước khi nhận báo cáo rỗng từ client. Giữ digest và quy tắc gửi lại theo phiên bản đích. Lưu engine/version/verified/alert_count vào `engine_runs` và metadata phù hợp. Không tạo test case hay finding giả. [001_initial.sql](../../database/migrations/001_initial.sql) giới hạn `test_cases.status`, `findings.result` và `findings.severity`. Cần migration mới trước khi nhập ALERT/INFORMATIONAL. Kiểm thử transaction, trả 201/200/409 và đọc lại lịch sử trên DB riêng. |
| Cặp 1 · Kiwi | [sync.ts](../../backend/src/kiwi/sync.ts) chỉ ánh xạ bốn trạng thái cũ và yêu cầu findings khi push. Chặn đồng bộ lượt rỗng và alert chưa có phán quyết. Không đổi ALERT thành FAILED. |
| Cặp 3 · KPI | [normalize_results.py](../../kpi-evaluation/scripts/normalize_results.py) chưa đọc `checks`, còn coi `instances` của ZAP là danh sách trong khi MVP trả số. Thêm đầu vào chuẩn hóa, giữ `ALERT` chưa phân loại. [calculate_kpi.py](../../kpi-evaluation/scripts/calculate_kpi.py) cần đối chiếu phạm vi, phiên bản đích và Ground Truth trước khi tính TP/FP/FN. Không lấy lượt rỗng làm TN hoặc dùng một GET để chấm toàn bộ API. |

Bàn giao [14 ca hợp đồng](../tests/e2e/test-report-contract.ts) và các mẫu trên cho Cặp 1 và Cặp 3. Chưa xác minh đường ghi PostgreSQL hay đồng bộ đầu cuối.
