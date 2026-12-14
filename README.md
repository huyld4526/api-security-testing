# API Security Testing – Cặp 3

## 1. Giới thiệu

Dự án xây dựng môi trường kiểm thử bảo mật API cho ứng dụng web và mobile, tập trung vào việc mô phỏng lỗ hổng, kiểm tra các biện pháp bảo vệ và đánh giá kết quả trước và sau khi khắc phục.

## 2. Mục tiêu

- Xây dựng môi trường kiểm thử API.
- Triển khai Mobile Backend V1 có lỗ hổng và V2 đã khắc phục.
- Xây dựng các kịch bản kiểm thử bảo mật.
- Thu thập bằng chứng kiểm thử.
- Xây dựng công cụ tính toán và đánh giá KPI.
- Xây dựng Threat Model và Security Checklist.

## 3. Cấu trúc dự án

```text
.
├── docker-compose.yml
├── requirements.txt
├── targets/
│   ├── crapi/
│   ├── juice-shop/
│   └── mobile-demo/
│       ├── app-client/
│       ├── backend-v1-vuln/
│       ├── backend-v2-patched/
│       ├── common/
│       ├── proxy-scripts/
│       └── tests/
├── kpi-evaluation/
│   ├── evidence/
│   ├── ground-truth/
│   ├── raw-scan-results/
│   ├── reports/
│   └── scripts/
├── security-docs/
│   ├── checklists/
│   └── threat-model/
└── scripts/
```

## 4. Thành phần chính

### Target Applications

- crAPI: môi trường thực hành kiểm thử bảo mật API.
- OWASP Juice Shop: ứng dụng phục vụ kiểm thử bảo mật.
- Mobile Demo: ứng dụng gồm frontend và hai phiên bản backend.

### Mobile Backend

- V1: phiên bản mô phỏng các lỗ hổng bảo mật.
- V2: phiên bản đã áp dụng biện pháp khắc phục.
- Common: chia sẻ cấu trúc và logic dùng chung giữa hai phiên bản.
- Tests: kiểm thử các kịch bản bảo mật.

### Mobile Client và Traffic Capture

Frontend hỗ trợ tương tác với Mobile Backend V1/V2. Các proxy script hỗ trợ thu thập HTTP traffic và che dữ liệu nhạy cảm trước khi lưu bằng chứng.

### KPI Evaluation

Bao gồm ground truth, evidence, dữ liệu scan mẫu, báo cáo và các script tính toán KPI.

### Security Documentation

Bao gồm Threat Model Report, Data Flow Diagram và Security Checklist.

## 5. Công nghệ

- Python, FastAPI
- Docker và Docker Compose
- JavaScript, Node.js
- pytest
- mitmproxy
- OpenAPI / Swagger

## 6. Cài đặt

Yêu cầu Python 3, Docker Desktop, Docker Compose và Node.js.

Tạo file cấu hình:

```powershell
Copy-Item .env.example .env
```

Cập nhật các biến môi trường trong `.env`, đặc biệt là JWT secret.

Cài đặt dependencies:

```powershell
pip install -r requirements.txt
```

Khởi chạy các dịch vụ được cấu hình trong Docker Compose:

```powershell
docker compose up -d
```

Khởi chạy Juice Shop nếu cần:

```powershell
docker compose --profile juice-shop up -d
```

crAPI sử dụng Docker Compose upstream riêng theo cấu hình tại `targets/crapi/README.md`.

## 7. Kiểm thử

Các kịch bản kiểm thử Mobile Demo được quản lý trong:

```text
targets/mobile-demo/tests/
```

Danh sách lỗ hổng kỳ vọng:

```text
kpi-evaluation/ground-truth/expected-vulns.json
```

Các công cụ đánh giá:

```text
kpi-evaluation/scripts/
```

Bằng chứng kiểm thử:

```text
kpi-evaluation/evidence/
```

## 8. Lưu ý bảo mật

- Chỉ sử dụng môi trường cho mục đích học tập và kiểm thử được cấp phép.
- Không công khai Mobile Backend V1 ra Internet.
- Không đưa file `.env`, JWT secret thật, token hoặc thông tin đăng nhập cá nhân lên Git.
- Cần xác minh trạng thái runtime của từng dịch vụ trước khi kết luận hệ thống đã hoạt động đầy đủ.
