# Step 6a: giải thích code (giao diện web, chạy trên máy)

Bước 6 chia làm 3 phần: **6a** giao diện (phần này), **6b** đăng nhập + lưu, **6c** deploy (Neon, Vercel, ingest hằng đêm).

## 1. Luồng màn hình

| Màn hình | File | Việc |
| --- | --- | --- |
| Chọn ngành + catalog year | `src/app/page.tsx`, `MajorPicker.tsx` | Tìm trong 500+ ngành (bảng `Program`), nhãn **Verified** (có file đã đối chiếu DARS) hoặc **Beta** |
| 1. Your progress | `ProgressTab.tsx` | Các ô yêu cầu theo nhóm, trạng thái Done / In progress / Open. Bấm "Done" / "Taking now" ngay trên ô còn thiếu, hoặc tìm môn để thêm. Bảng "Your courses" sửa trạng thái và điểm |
| 2. Roadmap | `RoadmapTab.tsx` | Mỗi kỳ một thẻ, mỗi môn kèm lý do và cảnh báo. Ô tự chọn (elective, GS) hiện là **"Choose: 400-Level CSE Elective"** kèm vài gợi ý, ô tìm kiếm đã lọc, và link ASU Class Search; chọn xong thì môn cụ thể thay vào ô (bấm **change** để chọn lại). Kỳ tới: link sang ASU Class Search + nút copy danh sách để dán vào Schedule Planner |
| 3. What if… | `WhatIfTab.tsx` | Số tín chỉ/kỳ (12–21), Summer, hoãn môn, học lại; hiện "Graduation moves earlier/later" so với lộ trình mặc định |
| Chi tiết môn | `CourseDrawer.tsx` | Prerequisite viết thành câu (`describe.ts`), cờ mơ hồ, chữ gốc của ASU, mở kỳ nào (đếm Fall/Spring/Summer từ Bước 2) |

## 2. API (`src/app/api/`)

- `GET /api/programs`: danh sách ngành + năm đã verified (đọc thư mục `data/requirements`).
- `POST /api/plan`: gửi các môn + tùy chọn, nhận audit + lộ trình (JSON). Zod kiểm tra input. **Server không lưu gì.**
- `GET /api/courses?q=`: tìm môn theo mã ("CSE310" cũng được) hoặc theo tên.
- `GET /api/courses/[code]`: chi tiết một môn.

## 3. Server (`src/lib/server/`)

- `catalog.ts`: tải 15.000 môn + cây prerequisite + quy luật mở lớp **một lần**, giữ trong bộ nhớ 1 giờ. `scripts/plan.ts` giờ dùng chung hàm này.
- `planService.ts`: gọi `audit` + `buildPlan` y như CLI; bỏ các hàm (`accepts`) trước khi trả JSON. Có what-if thì tính thêm lộ trình mặc định để so sánh.
- `programs.ts`: tên ngành từ slug, và `programWordsFor` ("Computer Science" → thêm "Comp Sci", "Cmp Sci", "Fulton"…) để đọc mệnh đề "... major" trong prerequisite.

## 4. Lưu ở đâu

Các môn bạn nhập nằm trong **localStorage** của trình duyệt (khóa `sundial:v1:ESCSEBS:2025`), mọi đọc/ghi đều bọc try/catch. Bước 6b chuyển sang tài khoản để mở được trên máy khác.

**Tự kiểm tra:** Vì sao trang gửi lại toàn bộ danh sách môn mỗi lần đổi, thay vì chỉ gửi môn vừa thêm? (Gợi ý: server không lưu gì.)
