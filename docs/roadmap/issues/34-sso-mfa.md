---
id: N52-34
title: Đăng nhập một lần (OIDC) và xác thực hai lớp
milestone: M3 Vận hành production
priority: P1
size: M
labels: [security, backend]
depends: [N52-29, N52-33]
private: false
---

## Bối cảnh

Tổ chức thường yêu cầu SSO. Postman đặt SSO ở phần bổ sung trả phí của gói Team, nên đây là điểm có thể cạnh tranh.

## Việc cần làm

- OIDC với PKCE, ánh xạ nhóm sang vai trò, tùy chọn bắt buộc SSO.
- TOTP cho tài khoản cục bộ, bắt buộc với ADMIN; mã khôi phục.
- Giữ một tài khoản khẩn cấp có cảnh báo khi dùng.

## Tiêu chí nghiệm thu

- [ ] Chạy với Keycloak trong CI và một nhà cung cấp thật.
- [ ] Gỡ người dùng khỏi nhóm thì mất quyền ở lần đăng nhập sau; phiên cũ có thời hạn.

## Cách kiểm thử

- Test sai state, nonce, issuer, audience; token hết hạn.

## Ngoài phạm vi

SAML và SCIM.
