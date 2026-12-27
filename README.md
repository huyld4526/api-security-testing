<h1 align="center">
  <img src="frontend/public/shield.svg" width="32" alt="" />
  N5.2 Security
</h1>

<p align="center">Kiểm thử bảo mật API giữa ứng dụng di động và backend, từ lần chạy đầu đến khi xác minh bản vá.</p>

<p align="center">
  <img src="docs/assets/stack.svg" width="420" alt="TypeScript · Node.js 24+ · PostgreSQL · Docker" />
</p>

<p align="center">
  <img src="docs/assets/mobile-retest.webp" width="100%" alt="Portal so sánh Mobile Backend v1 và v2: ca kiểm tra quyền xem hồ sơ chuyển từ Cần sửa sang Đạt." />
  <br />
  <sub>Mobile Backend · Dữ liệu mẫu · Cùng một ca kiểm thử trước và sau bản vá</sub>
</p>

<table align="center">
  <tr>
    <td align="center"><a href="#tính-năng">Tính năng</a></td>
    <td align="center"><a href="#cài-đặt">Cài đặt</a></td>
    <td align="center"><a href="#demo">Demo</a></td>
    <td align="center"><a href="docs/guide.md">Hướng dẫn</a></td>
  </tr>
</table>

## Tính năng

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Gửi request</strong><br /><br />
      Nhập cURL hoặc bộ sưu tập Postman. Lưu bản nháp, kiểm tra phản hồi và tìm lại request bằng <kbd>Ctrl</kbd> + <kbd>K</kbd>.
    </td>
    <td width="50%" valign="top">
      <strong>Kiểm thử theo phạm vi</strong><br /><br />
      Xem các ca đề xuất từ OpenAPI 3 hoặc Postman. Người quản trị duyệt phạm vi trước khi nhóm chạy bộ kiểm thử tự động.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <strong>Xem bằng chứng</strong><br /><br />
      Đối chiếu kết quả thực tế với kỳ vọng. Có thể nhờ Ollama giải thích lỗi và gợi ý cách sửa. AI không quyết định kết quả.
    </td>
    <td valign="top">
      <strong>Xác minh bản vá</strong><br /><br />
      So sánh từng ca giữa hai phiên bản. Xuất HTML, SARIF, CSV hoặc JSON và đồng bộ kết quả sang Kiwi TCMS nếu cần.
    </td>
  </tr>
</table>

## Cài đặt

Cần **Node.js 24+**, **Docker Desktop** đang chạy và **Python 3.12** cho bộ kiểm thử pytest. Chạy các lệnh từ thư mục gốc của dự án.

### 1. Khởi tạo trên máy mới

```sh
npm ci
npm run setup
npm run runner:install
```

`setup` tạo `.env`, khởi động PostgreSQL và nạp dữ liệu mẫu. Nếu đã có `.env`, không chạy lại `setup`. Xem [cài thủ công](docs/guide.md#cài-thủ-công) nếu dùng database riêng.

### 2. Tạo tài khoản Portal

Chạy **từng lệnh riêng** và đặt mật khẩu từ 12 đến 128 ký tự khi được hỏi. `ANALYST` yêu cầu kiểm thử, `ADMIN` duyệt. Người gửi yêu cầu không thể tự duyệt.

```sh
npm run user:set -- --email admin@example.com --name Admin --role ADMIN
```

```sh
npm run user:set -- --email analyst@example.com --name Analyst --role ANALYST
```

### 3. Mở Portal

```sh
npm start
```

Mở **[127.0.0.1:5176](http://127.0.0.1:5176)** và đăng nhập. Những lần sau chỉ cần bật Docker và chạy `npm start`. Nhấn <kbd>Ctrl</kbd> + <kbd>C</kbd> để dừng Portal, API và runner. PostgreSQL và lab vẫn chạy trong Docker.

> [!IMPORTANT]
> Bản này chạy cục bộ. Chỉ kiểm thử trong phạm vi được phép, dùng dữ liệu giả lập và giữ `.env` ngoài Git.

## Demo

**Xem ngay, không cần chạy kiểm thử:** vào **So sánh**, chọn **Mobile Backend v1** ở cột **Trước** và **v2** ở cột **Sau**. Với dữ liệu mẫu, ca kiểm tra quyền xem hồ sơ hiện **Đã khắc phục** như ảnh đầu trang.

| Trước | Sau | Portal kết luận |
| :--- | :--- | :--- |
| `FAIL` | `PASS` | **Đã khắc phục** |
| `FAIL` | `FAIL` | Vẫn cần sửa |
| `PASS` | `FAIL` | Mới phát sinh |
| `PASS` | `PASS` | Vẫn tốt |

Nếu một bên thiếu kết quả, gặp lỗi (`ERROR`) hoặc bỏ qua ca (`SKIPPED`), Portal hiển thị **Không thể so sánh**.

**Để có kết quả mới:** trong **Kiểm tra**, chọn Mobile Backend và bộ pytest. Sau khi một quản trị viên khác duyệt phạm vi, bấm **Bắt đầu**. Lặp lại với phiên bản còn lại rồi so sánh hai lượt vừa chạy.

[Hướng dẫn sử dụng](docs/guide.md) · [Cấu hình AI](docs/guide.md#đề-xuất-ca-kiểm-thử-bằng-llm) · [Nhập báo cáo ZAP](docs/guide.md#nhập-và-re-test) · [Kiwi TCMS](docs/guide.md#kiwi-tcms)

---

### License & Credits

**Giấy phép:** Dự án chưa công bố giấy phép sử dụng. Một số tài nguyên giao diện thuộc [SuperTokens](https://supertokens.com/); xem [ghi chú bản quyền](frontend/src/n52.css).

**Thực hiện:** Nhóm 15 · Đề tài N5.2 · Học kỳ doanh nghiệp UTH – VNPT NET.
