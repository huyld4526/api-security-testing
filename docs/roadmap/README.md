# Lộ trình đưa N5.2 lên production

Cập nhật: 27/12/2026. Dựa trên mã nguồn nhánh `feature/mirror-ui`, các lần chạy thử trên máy và tài liệu chính thức của những công cụ được so sánh.

## 1. Kết luận

N5.2 **đã kiểm thử được API do người dùng tự thêm** (thao tác đọc, trên một máy), nhưng **chưa sẵn sàng cho production**.

Đã có, từ DB trống và không cần LLM: thêm API, nhập OpenAPI hoặc Postman, khai báo tài khoản thử, tự sinh phép thử phân quyền, xin duyệt, chạy, xem kết quả. Đã thử với một API mẫu ngoài lab và Mobile v1, v2.

Ba điểm chặn tiếp theo, theo thứ tự quan trọng:

1. **Chưa đo trên API thật.** Chưa chạy trên crAPI hay API của đơn vị nào, chưa có số liệu báo nhầm và bỏ sót (N52-23, N52-52).
2. **Runner phải nằm cạnh DB.** Chưa đặt được trong mạng của khách hàng; bí mật đang được mã hóa trong DB của Portal (N52-10, N52-13).
3. **Chưa triển khai được sau HTTPS**, chưa có quy trình phục hồi (M3).

Issue nào đã làm một phần thì có mục **Đã có** ghi rõ phần xong và phần còn lại.

Phần nên giữ làm nền: quy trình hai người duyệt có ràng buộc trong DB, cổng phạm vi chặn từng request và dừng ngay khi thu hồi, so sánh trước và sau khi sửa, mô hình ngôn ngữ chạy tại chỗ, bộ che dữ liệu nhạy cảm.

## 2. Vị trí so với công cụ khác

Postman là nơi gửi request và cộng tác; N5.2 trả lời câu hỏi **"ai truy cập được dữ liệu của ai, và bản sửa đã đúng chưa?"**. Đối thủ trực tiếp là nhóm kiểm thử bảo mật API.

| Công cụ | Điểm mạnh | Kiểm tra chéo giữa các tài khoản | N5.2 cần làm gì |
| --- | --- | --- | --- |
| [Postman](https://www.postman.com/pricing/) | Client, collection, cộng tác, CLI, AI. Miễn phí cho cá nhân; Team 19 USD/người/tháng; SSO là phần bổ sung | Người dùng tự viết script | Đã có phần cốt lõi (mục 2.1), tự sinh phép thử |
| [StackHawk](https://docs.stackhawk.com/hawkscan/business-logic-testing/) | Kiểm tra BOLA, BFLA bằng nhiều tài khoản. [Wingman](https://www.stackhawk.com/pricing/) 10 USD/người/tháng, chạy trong Claude Code và Cursor | Có sẵn | Là đối thủ gần nhất. Khác biệt cần chứng minh: tự triển khai, phê duyệt, bằng chứng |
| [ZAP](https://www.zaproxy.org/docs/desktop/addons/access-control-testing/) | Miễn phí, mã mở, nhiều luật quét | Có, nhưng phải khai báo quy tắc truy cập bằng giao diện desktop | Dễ thiết lập hơn, có ma trận truy cập |
| [Schemathesis](https://schemathesis.readthedocs.io/en/latest/reference/checks) | Miễn phí, sinh dữ liệu mạnh từ đặc tả | Có kiểm tra bỏ qua xác thực; chưa thấy phép thử chéo hai người dùng trong tài liệu đã đọc | Bổ trợ, không cần cạnh tranh phần fuzz |
| [Akto](https://github.com/akto-api-security/akto) | Mã mở (MIT), có thư viện phép thử BOLA; hiện tập trung vào bảo mật AI agent | Có, bằng token của người tấn công | Gọn hơn, tập trung vào phân quyền và bằng chứng |

### 2.1 So với Postman, từng tính năng

| Tính năng | N5.2 | Ghi chú |
| --- | --- | --- |
| Gửi request, mọi kiểu body, cookie, chuyển hướng | Có | Tệp gửi kèm tối đa khoảng 14 MB, phản hồi hiện tối đa 5 MB |
| Bộ sưu tập, thư mục, môi trường, lịch sử, sinh mã nguồn | Có | Năm ngôn ngữ; Postman có nhiều hơn |
| Bearer, Basic, API key, OAuth 2.0 | Có | Chưa có Digest, AWS Signature, NTLM, Hawk, chứng chỉ phía client |
| Script `pm.*` | Phần lớn | Chưa có thư viện ngoài, `pm.vault`, visualizer |
| Chạy cả bộ, tệp dữ liệu, dòng lệnh, JUnit | Có | |
| Kiểm tra không cần code, bấm chọn giá trị | Có | |
| Bí mật riêng từng người, chỉ máy chủ đọc được | Có | |
| Kiểm thử phân quyền A/B từ bộ sưu tập | Có | Điểm khác biệt chính |
| Mock server, lịch chạy, tài liệu công khai | Chưa | |
| WebSocket, gRPC, MQTT | Chưa | GraphQL có, chưa đọc schema |
| Cộng tác: bình luận, nhánh, phiên bản cũ của request | Chưa | Đã chặn ghi đè lẫn nhau |
| Dùng khi không có mạng tới Portal, ứng dụng desktop | Chưa | |

**Định vị đề xuất:** *công cụ tự triển khai để kiểm thử và chứng minh phân quyền API, dành cho tổ chức không được đưa dữ liệu ra ngoài và cần dấu vết phê duyệt.* Bốn điểm phải chứng minh bằng số liệu, không chỉ nói:

| Cam kết | Đo bằng | Issue |
| --- | --- | --- |
| Có kết quả đầu tiên trong 30 phút | Quan sát 5 người dùng mới | N52-20 |
| Ít báo nhầm | Precision từ 95% trên bộ đo công khai, từ 90% trên API thật | N52-23, N52-52 |
| Dữ liệu và mật khẩu không rời hạ tầng khách | Dữ liệu mồi không xuất hiện trong DB, log, báo cáo | N52-15, N52-22 |
| Trả lời được ai duyệt, đã thử gì, kết quả ra sao | Nhật ký và ma trận truy cập | N52-12, N52-25 |

Các ngưỡng là mục tiêu đề xuất, chưa phải kết quả đã đo.

## 3. Phạm vi của 1.0

**Có:** một tổ chức cho mỗi bản cài, tự triển khai bằng Docker Compose; REST/JSON; nhập OpenAPI, Swagger 2.0 và Postman Collection; gửi và chạy request bằng tay; môi trường dev, test, staging; BOLA, BFLA, BOPLA, xác thực; chạy từ giao diện và CI.

**Chưa có:** SaaS dùng chung nhiều khách hàng, GraphQL, gRPC, SOAP, quét production có thao tác ghi, bảo vệ thời gian thực, mock server, WebSocket, gRPC.

## 4. Các mốc

Mỗi mốc có điều kiện qua mốc. Chưa đạt thì không chuyển sang mốc phụ thuộc.

| Mốc | Mục tiêu | Điều kiện qua mốc |
| --- | --- | --- |
| **M0** Nền phát hành sạch | Mã, giấy phép, bí mật và CI ở trạng thái phát hành được | Clone mới chạy được; không còn bí mật còn hiệu lực; không còn tài nguyên thiếu quyền; E2E chạy trong CI |
| **M1** Kiểm thử được API bất kỳ | Người dùng tự đưa API của mình vào, không sửa mã nguồn | Từ DB trống, đưa crAPI vào và có kết quả BOLA mà không viết code hay SQL, tắt LLM |
| **M2** Kết quả đáng tin | Phát hiện có bằng chứng và ít báo nhầm | Đạt ngưỡng của bộ đo; lập trình viên tái hiện được lỗi từ màn hình phát hiện |
| **M3** Vận hành production | Triển khai, phục hồi và giám sát được | Dựng trên máy sạch sau HTTPS; diễn tập khôi phục và mất DB đều đạt |
| **M4** Vào quy trình phát triển | Chạy trong CI, nhận dữ liệu từ Postman | PR có lỗi phân quyền mới bị chặn tự động trên dự án mẫu |
| **M5** Pilot và ra mắt 1.0 | Người ngoài nhóm dùng và muốn dùng tiếp | Ít nhất 2 trên 3 nhóm pilot dùng tiếp |

**Ba bản phát hành:**

- **Alpha nội bộ:** N52-01, 02, 10, 11, 13 đến 19, 21; các issue 11, 14 đến 21 đã có phần chính. Chứng minh được giá trị cốt lõi trên crAPI.
- **Beta cho pilot:** toàn bộ phụ thuộc của N52-52.
- **1.0:** N52-54 và mọi issue P0.

## 5. Thứ tự thực hiện

```mermaid
flowchart LR
  A[N52-10<br/>Kiến trúc] --> B[N52-13<br/>Giao thức runner]
  A --> C[N52-11<br/>Quản lý ứng dụng]
  B --> D[N52-14<br/>HTTPS, địa chỉ bất kỳ]
  B --> E[N52-15<br/>Hồ sơ kiểm thử]
  C --> E
  E --> F[N52-16<br/>Kiểu xác thực]
  D --> G[N52-18<br/>Tìm đối tượng]
  F --> G
  G --> H[N52-19<br/>Bộ kiểm tra tất định]
  I[N52-21<br/>Kết luận BOLA] --> J[N52-23<br/>Bộ đo]
  H --> J
  H --> K[N52-40<br/>CLI, CI]
  J --> P[N52-52<br/>Pilot]
  K --> P
  P --> Z[N52-54<br/>1.0]
```

**Đường găng:** 10 → 13 → 15 → 16 → 18 → 19 → 40 → 52 → 54. Chậm ở đây là chậm cả dự án, nên giao người mạnh nhất về backend.

**Bắt đầu ngay, không phải chờ nhau:** N52-01 (mở khóa M0), N52-10 (mở khóa M1), N52-21 (giảm báo nhầm), N52-45 (Kiwi, ưu tiên thấp hơn).

**Chia theo luồng việc:**

| Luồng | Issue |
| --- | --- |
| Lõi kiểm thử | 13, 14, 16, 18, 19, 21, 23, 26, 27 |
| Backend và dữ liệu | 10, 11, 12, 15, 17, 22, 24, 35, 36, 38, 41 |
| Giao diện và trải nghiệm | 03, 20, 25, 51 |
| Nền tảng, bảo mật và chất lượng | 01, 02, 04, 05, 28 đến 34, 37 |
| Tích hợp, sản phẩm và tài liệu | 40, 42 đến 45, 50, 52, 53, 54 |

## 6. Danh sách issue

Cỡ S, M, L thể hiện độ lớn tương đối, không phải số ngày. Chưa ghi ngày vì chưa biết số người và thời gian của nhóm.

### M0 Nền phát hành sạch

| ID | Issue | Ưu tiên | Cỡ | Phụ thuộc |
| --- | --- | --- | --- | --- |
| N52-01 | [Gộp mã về một nhánh phát hành và bật bảo vệ nhánh](issues/01-gop-nhanh-va-bao-ve.md) | P0 | S | – |
| N52-02 | Thu hồi bí mật từng lọt vào lịch sử Git và chặn tái diễn *(riêng tư)* | P0 | S | 01 |
| N52-03 | [Thay tài nguyên giao diện sao chép và công bố giấy phép](issues/03-giao-dien-rieng-va-license.md) | P0 | L | 01 |
| N52-04 | [Xử lý lỗ hổng phụ thuộc của engine và thêm cổng kiểm tra](issues/04-dependency-engine.md) | P0 | M | 01 |
| N52-05 | [Test trình duyệt đầu cuối và lint trong CI](issues/05-e2e-va-lint.md) | P0 | M | 01 |

### M1 Kiểm thử được API bất kỳ

| ID | Issue | Ưu tiên | Cỡ | Phụ thuộc |
| --- | --- | --- | --- | --- |
| N52-10 | [Quyết định kiến trúc: runner rời, ranh giới tin cậy và mô hình triển khai](issues/10-adr-kien-truc.md) | P0 | S | – |
| N52-11 | [Quản lý ứng dụng, phiên bản và môi trường từ giao diện](issues/11-quan-ly-target.md) | P0 | M | 10 |
| N52-12 | [Xác minh quyền kiểm thử và chặn nhầm môi trường production](issues/12-xac-minh-quyen-kiem-thu.md) | P0 | M | 11, 14 |
| N52-13 | [Runner kết nối qua HTTPS bằng token riêng, không truy cập DB](issues/13-giao-thuc-runner.md) | P0 | L | 10 |
| N52-14 | [Cổng phạm vi hỗ trợ HTTPS, địa chỉ bất kỳ, tiền tố đường dẫn và query](issues/14-gateway-moi-dia-chi.md) | P0 | L | 13 |
| N52-15 | [Hồ sơ kiểm thử cho mọi ứng dụng, thay cho lab-profile.json viết tay](issues/15-ho-so-kiem-thu.md) | P0 | L | 11, 13 |
| N52-16 | [Hỗ trợ các kiểu xác thực phổ biến](issues/16-kieu-xac-thuc.md) | P0 | M | 15 |
| N52-17 | [Nhập OpenAPI YAML, Swagger 2.0 và file lớn](issues/17-nhap-dac-ta.md) | P0 | M | 11 |
| N52-18 | [Tự tìm đối tượng thuộc từng tài khoản thử](issues/18-tim-doi-tuong.md) | P0 | L | 14, 15, 16 |
| N52-19 | [Bộ kiểm tra phân quyền tất định, sinh từ đặc tả và không cần LLM](issues/19-bo-kiem-tra-tat-dinh.md) | P0 | L | 15, 18 |
| N52-20 | [Trình hướng dẫn thiết lập lần đầu](issues/20-trinh-huong-dan.md) | P0 | M | 11, 15, 17, 19 |

### M2 Kết quả đáng tin

| ID | Issue | Ưu tiên | Cỡ | Phụ thuộc |
| --- | --- | --- | --- | --- |
| N52-21 | [Kết luận BOLA dựa trên nội dung phản hồi, không chỉ mã 2xx](issues/21-ket-luan-bola.md) | P0 | M | – |
| N52-22 | [Lưu bằng chứng request, response đã che để chứng minh phát hiện](issues/22-luu-bang-chung.md) | P0 | L | 13, 21 |
| N52-23 | [Bộ đo độ chính xác công khai và cổng chất lượng trong CI](issues/23-benchmark.md) | P0 | L | 19, 21 |
| N52-24 | [Vòng đời phát hiện: phân loại, báo nhầm, chấp nhận rủi ro](issues/24-vong-doi-phat-hien.md) | P0 | L | 21 |
| N52-25 | [Ma trận truy cập: vai trò nào gọi được thao tác nào](issues/25-ma-tran-truy-cap.md) | P0 | M | 19, 21 |
| N52-26 | [Bổ sung kiểm tra giới hạn tần suất, TLS, header và CORS cho mọi API](issues/26-kiem-tra-cau-hinh.md) | P1 | M | 14, 19 |
| N52-27 | [Kiểm thử thao tác sửa, xóa an toàn và có dọn dẹp](issues/27-thao-tac-ghi.md) | P1 | M | 18, 21 |

### M3 Vận hành production

| ID | Issue | Ưu tiên | Cỡ | Phụ thuộc |
| --- | --- | --- | --- | --- |
| N52-28 | [Đóng gói image và bộ triển khai production](issues/28-dong-goi.md) | P0 | L | 13 |
| N52-29 | [Chạy đúng sau HTTPS: tên miền, cookie Secure, CSP](issues/29-https-va-header.md) | P0 | M | 28 |
| N52-30 | [Runner và Portal tự phục hồi, trạng thái sức khỏe trung thực](issues/30-tu-phuc-hoi.md) | P0 | M | 13 |
| N52-31 | [Sao lưu, khôi phục và nâng cấp có diễn tập](issues/31-sao-luu-nang-cap.md) | P0 | M | 28 |
| N52-32 | [Log có cấu trúc, số đo và cảnh báo](issues/32-quan-sat.md) | P0 | M | 28, 30 |
| N52-33 | Chống dò mật khẩu mà không cho khóa tài khoản người khác *(riêng tư)* | P0 | M | 29 |
| N52-34 | [Đăng nhập một lần (OIDC) và xác thực hai lớp](issues/34-sso-mfa.md) | P1 | M | 29, 33 |
| N52-35 | [Phân trang, chỉ mục và ngân sách hiệu năng](issues/35-hieu-nang.md) | P0 | M | 24 |
| N52-36 | [Hàng đợi bền cho tác vụ AI và đo chất lượng mô hình](issues/36-hang-doi-ai.md) | P1 | M | 30 |
| N52-37 | [Mô hình đe dọa và kiểm thử bảo mật cho chính Portal](issues/37-ra-soat-bao-mat.md) | P0 | M | 12, 14, 22, 29, 33 |
| N52-38 | [Phân quyền theo dự án](issues/38-quyen-theo-du-an.md) | P1 | M | 11 |

### M4 Vào quy trình phát triển

| ID | Issue | Ưu tiên | Cỡ | Phụ thuộc |
| --- | --- | --- | --- | --- |
| N52-40 | [CLI và tích hợp CI/CD với cổng chất lượng](issues/40-cli-ci.md) | P0 | L | 13, 19, 24 |
| N52-41 | [Nhập Postman Collection và Environment](issues/41-nhap-postman.md) | P0 | M | 15, 17 |
| N52-42 | [SARIF dùng được với GitHub code scanning và xuất JUnit](issues/42-sarif-junit.md) | P1 | S | 24 |
| N52-43 | [Webhook và tạo issue trên Jira, GitHub](issues/43-webhook-jira.md) | P1 | M | 24 |
| N52-44 | [Kết nối trực tiếp với IDE Agent qua MCP](issues/44-mcp-agent.md) | P1 | M | 22, 24, 40 |
| N52-45 | [Kiwi TCMS: báo lỗi cụ thể và đồng bộ lại an toàn](issues/45-kiwi-loi-ro.md) | P1 | M | – |

### M5 Pilot và ra mắt 1.0

| ID | Issue | Ưu tiên | Cỡ | Phụ thuộc |
| --- | --- | --- | --- | --- |
| N52-50 | [Tài liệu người dùng, vận hành và bản dùng thử](issues/50-tai-lieu.md) | P0 | M | 20, 28, 31, 40 |
| N52-51 | [Trang giới thiệu đúng với năng lực và có so sánh trung thực](issues/51-trang-gioi-thieu.md) | P0 | S | 03, 23 |
| N52-52 | [Pilot với ba API thật và đo giá trị](issues/52-pilot.md) | P0 | L | 12, 20, 22, 23, 25, 28, 29, 30, 31, 32, 37, 40 |
| N52-53 | [Điều khoản sử dụng, quyền riêng tư và kênh báo lỗ hổng](issues/53-phap-ly.md) | P0 | S | 02, 03 |
| N52-54 | [Phát hành 1.0: phiên bản, nâng cấp và hỗ trợ](issues/54-phat-hanh-1-0.md) | P0 | S | 04, 05, 35, 41, 50, 51, 52, 53 |

Issue ghi *riêng tư* mô tả điểm yếu chưa vá. Nội dung nằm trong `issues/private/`, thư mục này không được đưa vào Git khi repo còn công khai.

## 7. Điều kiện phát hành 1.0

- [ ] Mọi issue P0 đã đóng, kèm bằng chứng cho từng tiêu chí nghiệm thu.
- [ ] Cài mới từ DB trống và nâng cấp từ beta đều qua trên môi trường giống production.
- [ ] Bộ đo đạt ngưỡng và tái lập được bằng một lệnh.
- [ ] Khôi phục từ bản sao lưu đạt RPO và RTO đã chốt.
- [ ] Không còn lỗ hổng high hoặc critical trong Portal, runner và gói phụ thuộc.
- [ ] Ba pilot đã kết thúc, ít nhất hai nhóm dùng tiếp.
- [ ] Có người trực sự cố, kênh báo lỗ hổng và đường quay lui đã diễn tập.

## 8. Rủi ro chính

| Rủi ro | Dấu hiệu sớm | Cách xử lý |
| --- | --- | --- |
| Thiết lập quá khó nên người dùng bỏ | Không tự tìm được ID đối tượng, phải điền tay nhiều | Dồn sức cho N52-18 và N52-20 trước mọi tính năng khác |
| Báo nhầm làm mất niềm tin | Precision dưới 90% ở pilot | Chuyển trường hợp thiếu bằng chứng sang Chưa rõ, không báo lỗi |
| Bị dùng để quét trái phép | Mục tiêu công khai chưa xác minh | N52-12 là điều kiện bắt buộc trước khi cho dùng ngoài nhóm |
| Không đủ khác biệt so với StackHawk, ZAP | Nhóm pilot không dùng tiếp | Dừng ra mắt, xem lại định vị; không bù bằng cách thêm tính năng |
| Phần Gửi request kéo nguồn lực khỏi kiểm thử phân quyền | Yêu cầu mới chủ yếu để đuổi kịp Postman | Giữ ở mức hiện tại cho đến khi có số liệu pilot |
| Ôm quá nhiều việc | Nhiều issue P1 chen vào trước M2 | P1 chỉ bắt đầu khi mốc chứa nó đã hết P0 |

## 9. Quyết định cần chốt

Kế hoạch đang dùng mặc định dưới đây. Đổi mặc định nào thì sửa issue tương ứng.

| Câu hỏi | Mặc định | Ảnh hưởng |
| --- | --- | --- |
| Tự triển khai hay SaaS? | Tự triển khai, một tổ chức mỗi bản cài | N52-10, 28, 38 |
| Mã mở hay đóng? | Chưa chọn; phải chốt trước khi thêm `LICENSE` | N52-03 |
| Xin phép SuperTokens hay thay giao diện? | Thay giao diện | N52-03 |
| Kiwi có bắt buộc ở 1.0? | Tùy chọn | N52-45 |
| Đơn vị nào cho pilot, ai ký cho phép kiểm thử? | Cần VNPT NET xác nhận một API nội bộ | N52-12, 52 |

## 10. Quy ước làm việc

- **Bắt đầu một issue khi:** các phụ thuộc đã đóng, tiêu chí nghiệm thu đã rõ, có một người chịu trách nhiệm chính.
- **Đóng một issue khi:** mọi ô nghiệm thu có bằng chứng (test, ảnh, log hoặc biên bản), CI xanh, có người khác duyệt, tài liệu liên quan đã cập nhật, đã thử trên DB không seed nếu có đổi dữ liệu.
- **Issue cỡ L** phải được tách thành PR nhỏ, mỗi PR tự chạy được.

Nhóm theo dõi công việc bằng **GitHub Issues**. Kiểm tra bộ issue rồi tạo trên GitHub; chạy lại chỉ thêm issue còn thiếu:

```bash
node scripts/publish-issues.mjs                      # chỉ kiểm tra
node scripts/publish-issues.mjs --github owner/repo  # cần GITHUB_TOKEN, bỏ qua issue riêng tư
node scripts/publish-issues.mjs --csv issues.csv     # khi cần chuyển sang công cụ khác
```
