---
id: N52-54
title: Phát hành 1.0: phiên bản, nâng cấp và hỗ trợ
milestone: M5 Pilot và ra mắt 1.0
priority: P0
size: S
labels: [release]
depends: [N52-04, N52-05, N52-35, N52-41, N52-50, N52-51, N52-52, N52-53]
private: false
---

## Bối cảnh

Cần một điểm chốt rõ ràng để nói "dùng được trong production", dựa trên bằng chứng chứ không theo cảm nhận.

## Việc cần làm

- Đánh phiên bản theo SemVer cho Portal, runner, CLI và bảng tương thích giữa chúng.
- Ghi chú phát hành, đường nâng cấp, thời hạn hỗ trợ, người trực sự cố.
- Rà danh sách điều kiện 1.0 trong `docs/roadmap/README.md`.

## Tiêu chí nghiệm thu

- [ ] Mọi issue P0 đã đóng kèm bằng chứng nghiệm thu.
- [ ] Cài mới và nâng cấp từ bản thử nghiệm đều qua trên môi trường giống production.
- [ ] Có người chịu trách nhiệm trực và đã diễn tập quay lui.

## Cách kiểm thử

- Diễn tập phát hành một lần trước ngày chính thức.
