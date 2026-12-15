# Bước 6b: đăng nhập và lưu kế hoạch vào tài khoản

Không đăng nhập thì Sundial vẫn chạy như cũ: dữ liệu nằm trong trình duyệt (localStorage).
Đăng nhập chỉ để mở kế hoạch trên máy khác.

## Các phần

| File | Làm gì |
| --- | --- |
| `src/auth.ts` | Cấu hình Auth.js: GitHub và/hoặc Google (bật khi có key trong `.env`), session lưu trong database, bỏ access token trước khi lưu |
| `prisma/schema.prisma` | Thêm `User`, `Account`, `Session`, `VerificationToken` (theo Auth.js) và `SavedPlan` (một dòng cho mỗi sinh viên × ngành × năm catalog) |
| `src/lib/server/schemas.ts` | Zod dùng chung cho `/api/plan` và `/api/saved` |
| `src/app/api/saved/[plan]/[year]` | GET / PUT / DELETE kế hoạch của người đang đăng nhập |
| `src/app/api/account` | DELETE: xoá tài khoản và mọi kế hoạch |
| `src/app/AuthButton.tsx` | Nút "Sign in to save" / "Sign out" trên thanh trên cùng |
| `src/app/plan/[plan]/[year]/sync.ts` | Đồng bộ: bản nào mới hơn (theo `savedAt`) thắng; sau đó lưu lên tài khoản 1 giây sau lần sửa cuối |

## Vì sao làm vậy

- **Session trong database, không dùng JWT:** bấm Sign out là session bị xoá ở server.
- **Không giữ token GitHub/Google:** Sundial không gọi GitHub hay Google thay sinh viên, nên giữ token chỉ thêm rủi ro.
- **Lưu nguyên JSON:** trang planner đã có sẵn trạng thái này; server chỉ kiểm tra bằng Zod và giới hạn 100 KB.
- **Lưu thất bại không làm mất gì:** bản trong trình duyệt vẫn còn, trang báo "Could not reach your account".
