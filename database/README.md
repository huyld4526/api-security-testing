# CSDL N5.2 — PostgreSQL

Schema dành cho API TypeScript; frontend không kết nối trực tiếp database. Yêu cầu PostgreSQL 13+.

## Tạo mới và nâng cấp

Đặt `MIGRATION_DATABASE_URL` trong `.env` gốc trỏ tới tài khoản **sở hữu schema**, sao lưu nếu đã có dữ liệu, rồi chạy từ thư mục gốc:

```bash
npm run db:migrate             # áp dụng các migration còn thiếu
npm run db:migrate -- --seed   # kèm dữ liệu mẫu, chỉ dùng khi phát triển
```

Lệnh ghi lại migration đã chạy trong bảng `schema_migrations`. Database tạo thủ công trước đây được nhận diện tự động, không chạy lại `001`–`003`. Không sửa file migration đã áp dụng: lệnh sẽ dừng; hãy thêm file mới.

Sau mỗi lần chạy, `roles.sql` tạo tài khoản ứng dụng `n52_app` nếu chưa có và cấp lại quyền. Tài khoản mới chưa có mật khẩu; đặt bằng tài khoản quản trị, ví dụ với container `postgres-n52`:

```bash
docker exec -it postgres-n52 psql -U n52_admin -d n52_security -c '\password n52_app'
```

Không ghi mật khẩu trong repo. Dữ liệu seed là ví dụ, không phải kết quả quét hay đồng bộ thật. Không chạy seed trên production.

## Quan hệ

`targets → target_versions → input_sources / endpoints / scan_runs`. Bảng `input_source_endpoints` ánh xạ nhiều-nhiều và ràng buộc cùng phiên bản. `scan_runs → scan_steps / engine_runs / test_cases → findings → finding_evidence`. `retest_comparisons → retest_items` đối chiếu hai scan của cùng target; `kiwi_sync_jobs` lưu lần đồng bộ và `kiwi_mappings` lưu liên kết Kiwi. `audit_logs` ghi hành động. `users → sessions` lưu phiên đăng nhập; `scan_scopes` lưu yêu cầu và phê duyệt phạm vi, `scan_runs.scope_id` trỏ tới phạm vi đã duyệt.

Hai trigger giữ quy tắc phạm vi: `scan_scope_guard` không cho sửa nội dung đã gửi duyệt và chỉ cho phép `PENDING → APPROVED/REJECTED`, `APPROVED → REVOKED`; `scan_run_scope` chỉ cho một lượt chạy vào `PENDING` hoặc `RUNNING` khi phạm vi đang hiệu lực. Báo cáo nhập vào được lưu thẳng ở `COMPLETED` nên không cần phạm vi. Tệp OpenAPI nhập vào chỉ lưu `content_hash`; phần đọc được nằm ở `endpoints.metadata`, và lần nhập mới nhất của mỗi phiên bản là danh mục hiện hành. `proposal_batches → test_proposals` lưu đề xuất của mô hình ngôn ngữ và quyết định của người duyệt; chỉ đề xuất `ACCEPTED` được dựng thành ca của bộ AI. `finding_explanations` lưu lời giải thích của mô hình cho một mục không đạt, tách khỏi kết quả. `traffic_operations` lưu phương thức, đường dẫn và mã trạng thái lấy từ lưu lượng app (`input_sources` loại `PROXY_HAR_TRAFFIC`). Lượt chạy từ Portal có `scan_runs.suite`; chỉ mục `scan_runs_active_idx` không cho hai lượt chạy cùng lúc trên một phiên bản mục tiêu. Runner giữ advisory lock `(52, 1)` suốt thời gian hoạt động.

Bảng dùng UUID; thời điểm là `timestamptz`. Trạng thái và loại được ràng buộc bằng `CHECK` trong migration. API/worker chịu trách nhiệm cập nhật `updated_at`, kiểm tra chuyển trạng thái và tính đúng `change_type` từ kết quả hai lần chạy. `fingerprint` phải ổn định giữa các phiên bản, được backend định nghĩa dựa trên target, endpoint chuẩn hóa và loại test; không chứa bí mật. `kiwi_mappings.local_id` là tham chiếu đa hình: backend phải kiểm tra đối tượng theo `local_type` và không tạo mapping mồ côi. Không hard-code TP-1/TR-1; seed không tạo kết nối Kiwi.

## Bảo mật

Token và mật khẩu của tài khoản thử và biến bí mật của phần Gửi request chỉ nằm ở cột `access_accounts.secret`, `client_secrets.secret`, đã mã hóa bằng `N52_SECRET_KEY` ngoài database; bản sao lưu database không đủ để đọc chúng. Không lưu credential ở nơi nào khác, kể cả `config_snapshot`, `metadata`, URL, lỗi hay audit log. API nhập báo cáo chỉ chấp nhận metadata kết quả theo hợp đồng; không nhận request/response gốc. Nếu hệ thống khác ghi bằng chứng theo schema, bên ghi phải che dữ liệu trước khi lưu: các cột `*_sanitized` không tự động che. Mật khẩu Portal chỉ lưu dạng băm scrypt, token phiên chỉ lưu dạng SHA-256. `n52_app` chỉ được thêm vào `audit_logs`, không sửa hay xóa, và không xóa được `scan_scopes`.

## Truy vấn màn hình

- Overview: tổng hợp `scan_runs`, `findings` và `kiwi_sync_jobs` theo target; chỉ tính job thành công khi thực sự đồng bộ.
- Targets & scans: `targets` / `target_versions`, `input_sources`, `scan_runs`, `scan_steps`.
- Findings: `findings` lọc theo `scan_run_id`, `category`, `severity`, `result`, join `endpoints` và `finding_evidence`.
- Re-test: `retest_comparisons` / `retest_items`, join finding hai phía.
- Kiwi: `kiwi_sync_jobs` và `kiwi_mappings`; trạng thái thực tế truy xuất từ backend/Kiwi.
