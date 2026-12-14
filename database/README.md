# CSDL N5.2 — PostgreSQL

Schema dành cho backend tương lai; frontend hiện không kết nối trực tiếp database. Yêu cầu PostgreSQL 13+ và `psql`. Chạy migration **một lần trên database trống** (không tự động xóa dữ liệu). Sao lưu trước khi áp dụng lên môi trường đã có dữ liệu; dùng tài khoản migration riêng với quyền phù hợp.

```bash
createdb n52_security
psql -X -v ON_ERROR_STOP=1 -d n52_security -f database/migrations/001_initial.sql
# Chỉ dùng cho môi trường phát triển:
psql -X -v ON_ERROR_STOP=1 -d n52_security -f database/seed.sql
```

Với máy chủ khác, cấu hình `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` và xác thực bằng cơ chế bảo mật của PostgreSQL (ví dụ `.pgpass`), không ghi mật khẩu trong repo. Dữ liệu seed là ví dụ, không phải kết quả quét hay đồng bộ thật. Không chạy seed trên production.

## Quan hệ

`targets → target_versions → input_sources / endpoints / scan_runs`. Bảng `input_source_endpoints` ánh xạ nhiều-nhiều và ràng buộc cùng phiên bản. `scan_runs → scan_steps / engine_runs / test_cases → findings → finding_evidence`. `retest_comparisons → retest_items` đối chiếu hai scan của cùng target; `kiwi_sync_jobs` lưu lần đồng bộ và `kiwi_mappings` lưu liên kết Kiwi. `audit_logs` ghi hành động.

Bảng dùng UUID; thời điểm là `timestamptz`. Trạng thái và loại được ràng buộc bằng `CHECK` trong migration. API/worker chịu trách nhiệm cập nhật `updated_at`, kiểm tra chuyển trạng thái và tính đúng `change_type` từ kết quả hai lần chạy. `fingerprint` phải ổn định giữa các phiên bản, được backend định nghĩa dựa trên target, endpoint chuẩn hóa và loại test; không chứa bí mật. `kiwi_mappings.local_id` là tham chiếu đa hình: backend phải kiểm tra đối tượng theo `local_type` và không tạo mapping mồ côi. Không hard-code TP-1/TR-1; seed không tạo kết nối Kiwi.

## Bảo mật

Không lưu credential trong bất kỳ bảng nào, kể cả `config_snapshot`, `metadata`, URL, lỗi hay audit log. Backend phải sanitize URL, file HAR, request/response và mọi nội dung trước khi lưu; các cột `*_sanitized` là hợp đồng, không phải cơ chế tự động che. Dùng secret manager và storage được kiểm soát cho credential/file, giới hạn quyền database, mã hóa và thời hạn lưu theo chính sách triển khai. Migration này không tạo đăng nhập, phân quyền ứng dụng, API, worker hay tích hợp Kiwi.

## Truy vấn màn hình

- Overview: tổng hợp `scan_runs`, `findings` và `kiwi_sync_jobs` theo target; chỉ tính job thành công khi thực sự đồng bộ.
- Targets & scans: `targets` / `target_versions`, `input_sources`, `scan_runs`, `scan_steps`.
- Findings: `findings` lọc theo `scan_run_id`, `category`, `severity`, `result`, join `endpoints` và `finding_evidence`.
- Re-test: `retest_comparisons` / `retest_items`, join finding hai phía.
- Kiwi: `kiwi_sync_jobs` và `kiwi_mappings`; trạng thái thực tế truy xuất từ backend/Kiwi.
