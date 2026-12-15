# Step 2: giải thích code

Mục tiêu: biết **môn nào thường mở kỳ nào**. Lịch lớp của các kỳ tương lai (Fall 2027, Spring 2028…) chưa được công bố, nên planner dựa vào quy luật suy ra từ 7 kỳ đã qua (Spring 2025 → Spring 2027).

## 1. `src/lib/asu/endpoints.ts`: mã kỳ và tham số phân trang

- `termCode(2026, "fall")` trả `"2267"`; `termSeason("2264")` trả `"summer"`. Mã đã được xác nhận bằng response `terms` (lưu ở `samples/terms.json`).
- `SCROLL_PARAM = "scrollId"`: tên tham số gửi kèm khi xin trang 2, 3… **Đây là giả định**: ta chưa thấy URL thật của trang 2. Phần 2 bên dưới giải thích vì sao đoán sai cũng không nguy hiểm.

## 2. `src/lib/asu/classes.ts`: lấy đủ mọi trang

API `classes` trả **tối đa 200 section mỗi trang**, kèm `total.value` (tổng số section) và `scrollId` (chìa khóa để xin trang tiếp). MAT kỳ 2271 có 441 section = 200 + 200 + 41.

`fetchAllClasses` lặp:
1. Gọi trang 1 (không có `scrollId`).
2. Gom section vào một `Map` theo `classNbr`, nên một section có lặp lại cũng chỉ tính một lần.
3. Đủ `total` thì dừng. Chưa đủ thì gọi trang tiếp với `scrollId` của response vừa nhận.

**Hai lớp bảo vệ:**
- Nếu trang 2 trở đi **không thêm section mới nào**, nghĩa là API đã bỏ qua tham số phân trang và trả lại trang 1. Hàm ném `PaginationError` và script **dừng ngay**, thay vì lưu một subject thiếu dữ liệu hay lặp vô hạn. Đây là cách phát hiện nếu `SCROLL_PARAM` đoán sai.
- Tối đa 50 trang (10.000 section) để không bao giờ lặp vô hạn.

Mỗi trang được lưu dữ liệu thô riêng (`page: "1"`, `"2"`…), giống Step 1.

**Tự kiểm tra:** Vì sao dùng `Map` theo `classNbr` thay vì nối mảng? Nếu `total` bị thiếu trong response thì hàm làm gì?

## 3. `src/lib/asu/normalize.ts`: thêm `location` và `status`

- `location`: TEMPE, WEST, POLY, DTPHX, **ICOURSE**, **ASUONLINE**…
- **iCourse khác ASU Online:** cả hai đều học online, nhưng iCourse **mở cho sinh viên campus**, còn ASU Online thì không. Vì vậy `asuOnlineOnly` chỉ đúng với `ASUONLINE`.
- `status` (`CLASSSTAT`): `A` là đang hoạt động. Section bị hủy không được tính.

## 4. `src/lib/offerings/inferPattern.ts`: suy quy luật

Đầu vào: các kỳ môn có mở (`offeredTerms`) và các kỳ đã quan sát (`observedTerms`). Hàm đếm theo mùa rồi phân loại:

| Quy luật | Điều kiện |
| --- | --- |
| `fall-and-spring` | Mở ở **mọi** kỳ Fall và **mọi** kỳ Spring đã quan sát |
| `fall-only` | Mở mọi kỳ Fall, **không** kỳ Spring nào |
| `spring-only` | Ngược lại |
| `irregular` | Mở một số nhưng không phải tất cả kỳ Fall/Spring |
| `summer-only` | Chỉ mở kỳ hè |
| `not-offered` | Không mở kỳ nào trong 7 kỳ |

Kèm theo:
- `summer`: có mở hè ít nhất một lần không (tách riêng, vì hè là tùy chọn).
- `confidence`: `"low"` khi mùa quyết định chỉ được quan sát **một lần**. Ví dụ chỉ thấy 1 kỳ Fall thì chưa đủ để kết luận "chỉ mở Fall". Đây là lý do lấy 7 kỳ thay vì 4.
- `offeredInSeason(pattern, "fall")`: hàm planner sẽ dùng ở Step 5 để hỏi "kỳ Fall tương lai có thể xếp môn này không?". Với `irregular`, câu trả lời là "có thể, nhưng không chắc".

**Tự kiểm tra:** Một môn mở Fall 2025, Spring 2026, Fall 2026, nhưng không mở Spring 2025 và Spring 2027. Quy luật là gì?

## 5. `prisma/schema.prisma`: 3 bảng mới

- `Offering`: mỗi section một dòng, khóa (`term`, `classNbr`).
- `ClassIngest`: đánh dấu (kỳ, subject) nào **đã lấy xong**. Kỳ đã qua không thay đổi, nên lần chạy sau bỏ qua chúng; chỉ kỳ hiện tại (`--current`, mặc định 2271) được lấy lại.
- `OfferingPattern`: quy luật của từng môn, khóa (`subject`, `catalogNbr`) giống bảng `Course`.

## 6. `scripts/ingest-classes.ts`: chạy tất cả

1. Kiểm tra database trước khi gọi ASU (như Step 1).
2. Với từng kỳ × subject: bỏ qua nếu đã xong (trừ khi `--force`), nếu không thì `fetchAllClasses`, rồi trong **một transaction**: xóa section cũ của (kỳ, subject), ghi section mới, đánh dấu `ClassIngest`.
3. Cuối cùng, tính lại `OfferingPattern` cho **mọi môn** trong bảng `Course`, chỉ đếm section campus (đang hoạt động, không phải ASU Online).
4. In tóm tắt: số section, số kỳ đã bỏ qua, phân bố quy luật, subject lỗi.

**Tự kiểm tra:** Vì sao ghi section và đánh dấu `ClassIngest` trong cùng một transaction?

## 7. Tests: 31 test (12 test mới)

| File | Kiểm tra gì |
| --- | --- |
| `classes.test.ts` | Đọc trang MAT thật; iCourse không bị coi là ASU Online; theo đủ 3 trang và gửi đúng `scrollId`; dừng sau 1 trang khi đủ; **báo lỗi khi trang 2 lặp lại trang 1** |
| `inferPattern.test.ts` | Mã mùa; 6 quy luật; `confidence` thấp khi chỉ thấy 1 kỳ Fall; bỏ qua kỳ ngoài phạm vi quan sát |

## Việc bạn cần làm

1. Giải nén đè lên repo, chạy `npm install` (để sinh lại Prisma client), rồi tạo migration:
   ```bash
   npx prisma migrate dev --name offerings && npm test
   ```
2. Chạy CSE trước (7 kỳ, khoảng vài chục request):
   ```bash
   npm run ingest:classes -- --terms 2251,2254,2257,2261,2264,2267,2271 --subjects CSE
   ```
   - Nếu báo `PaginationError`: tên tham số `scrollId` sai. Mở DevTools ở Class Search với một subject lớn (MAT), cuộn xuống cuối, chuột phải vào request `classes` **thứ hai** → Copy → Copy URL, gửi cho Claude.
3. Đối chiếu 5 môn với Class Search: CSE 240, 310, 355, 485, 486.
   ```bash
   docker compose exec db psql -U sundial -c "SELECT subject, \"catalogNbr\", pattern, summer, \"fallOffered\", \"fallObserved\", \"springOffered\", \"springObserved\", confidence FROM \"OfferingPattern\" WHERE subject='CSE' AND \"catalogNbr\" IN ('240','310','355','485','486');"
   ```
4. Chạy MAT (subject có phân trang) để chắc phân trang đúng, rồi chạy toàn trường (khoảng 1–1,5 giờ, chỉ một lần).
5. Commit, push, gửi Claude phần tóm tắt JSON.
