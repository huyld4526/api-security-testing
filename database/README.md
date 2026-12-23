# CSDL N5.2 — PostgreSQL

Schema dành cho API TypeScript; frontend không kết nối trực tiếp database. Yêu cầu PostgreSQL 13+ và `psql`. Sao lưu trước khi nâng cấp; dùng tài khoản migration chạy các file còn thiếu theo thứ tự, mỗi file đúng một lần. Nếu đã có `002`, chỉ chạy `003`.

```bash
createdb n52_security
psql -X -v ON_ERROR_STOP=1 -d n52_security -f database/migrations/001_initial.sql
psql -X -v ON_ERROR_STOP=1 -d n52_security -f database/migrations/002_report_portal.sql
psql -X -v ON_ERROR_STOP=1 -d n52_security -f database/migrations/003_report_provenance.sql
# Chỉ dùng cho môi trường phát triển:
psql -X -v ON_ERROR_STOP=1 -d n52_security -f database/seed.sql
```

Với máy chủ khác, cấu hình `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` và xác thực bằng cơ chế bảo mật của PostgreSQL (ví dụ `.pgpass`), không ghi mật khẩu trong repo. Dữ liệu seed là ví dụ, không phải kết quả quét hay đồng bộ thật. Không chạy seed trên production.

## Quan hệ

`targets → target_versions → input_sources / endpoints / scan_runs`. Bảng `input_source_endpoints` ánh xạ nhiều-nhiều và ràng buộc cùng phiên bản. `scan_runs → scan_steps / engine_runs / test_cases → findings → finding_evidence`. `retest_comparisons → retest_items` đối chiếu hai scan của cùng target; `kiwi_sync_jobs` lưu lần đồng bộ và `kiwi_mappings` lưu liên kết Kiwi. `audit_logs` ghi hành động.

Bảng dùng UUID; thời điểm là `timestamptz`. Trạng thái và loại được ràng buộc bằng `CHECK` trong migration. API/worker chịu trách nhiệm cập nhật `updated_at`, kiểm tra chuyển trạng thái và tính đúng `change_type` từ kết quả hai lần chạy. `fingerprint` phải ổn định giữa các phiên bản, được backend định nghĩa dựa trên target, endpoint chuẩn hóa và loại test; không chứa bí mật. `kiwi_mappings.local_id` là tham chiếu đa hình: backend phải kiểm tra đối tượng theo `local_type` và không tạo mapping mồ côi. Không hard-code TP-1/TR-1; seed không tạo kết nối Kiwi.

## Bảo mật

Không lưu credential trong bất kỳ bảng nào, kể cả `config_snapshot`, `metadata`, URL, lỗi hay audit log. API nhập báo cáo chỉ chấp nhận metadata kết quả theo hợp đồng; không nhận request/response gốc. Nếu hệ thống khác ghi bằng chứng theo schema, bên ghi phải che dữ liệu trước khi lưu: các cột `*_sanitized` không tự động che. CSDL không cung cấp đăng nhập hay phân quyền người dùng cho Portal.

## Truy vấn màn hình

- Overview: tổng hợp `scan_runs`, `findings` và `kiwi_sync_jobs` theo target; chỉ tính job thành công khi thực sự đồng bộ.
- Targets & scans: `targets` / `target_versions`, `input_sources`, `scan_runs`, `scan_steps`.
- Findings: `findings` lọc theo `scan_run_id`, `category`, `severity`, `result`, join `endpoints` và `finding_evidence`.
- Re-test: `retest_comparisons` / `retest_items`, join finding hai phía.
- Kiwi: `kiwi_sync_jobs` và `kiwi_mappings`; trạng thái thực tế truy xuất từ backend/Kiwi.
