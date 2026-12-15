# Step 1: giải thích code

Đọc file này trước khi đọc code. Mỗi phần có **câu hỏi interviewer có thể hỏi** để bạn tự kiểm tra.

## 1. `src/lib/asu/client.ts`: gọi API của ASU một cách lịch sự

Mọi request tới ASU đi qua class `AsuClient`. Nó làm 3 việc:

- **Gửi đúng header như trang của ASU:** `Authorization: Bearer null`, và `credentials: "omit"` để không bao giờ gửi cookie.
- **Chờ giữa các request** (`waitTurn`): nhớ thời điểm request trước, nếu chưa đủ `minIntervalMs` (1,5 giây) thì ngủ cho đủ.
- **Thử lại khi lỗi tạm thời** (429, 500, 502, 503, 504, hoặc lỗi mạng): chờ theo `Retry-After` nếu server gửi, nếu không thì chờ 2 s, 4 s, 8 s, 16 s (exponential backoff) cộng một chút ngẫu nhiên (jitter). Lỗi 404 thì không thử lại, vì thử lại cũng vô ích.

`fetchImpl`, `sleep`, `now` được truyền vào từ ngoài (dependency injection). Nhờ vậy test chạy với "đồng hồ giả", không phải chờ thật và không gọi mạng thật.

**Tự kiểm tra:**
- Vì sao có jitter? (Nếu nhiều tiến trình cùng lỗi một lúc, jitter giúp chúng không cùng thử lại một lúc.)
- Vì sao không retry 404?
- Nếu ASU trả 429 liên tục thì chuyện gì xảy ra? (Sau `maxRetries` lần thì ném lỗi; `runIngest` ghi subject đó vào `failedSubjects` rồi chạy tiếp.)

## 2. `src/lib/asu/endpoints.ts`: các endpoint

Gom tất cả URL và tham số vào một chỗ. Những chỗ ghi `VERIFY` là **chưa xác nhận**: đường dẫn của `terms`, `subjects`, và việc gọi `courses` không có `catalogNbr` có trả cả subject không. Đó là việc đầu tiên bạn cần kiểm tra (phần 6).

`termCode(2027, "spring")` trả `"2271"`. Mã fall (`7`) và summer (`4`) mới là suy đoán.

## 3. `src/lib/asu/normalize.ts`: dữ liệu thô thành bản ghi gọn

- `normalizeCourses`: dùng **Zod** kiểm tra từng dòng. Dòng nào sai định dạng thì bỏ qua (dữ liệu thô vẫn còn trong `raw_snapshots` để xem lại), không làm hỏng cả lượt chạy. Chuỗi tiên quyết lấy từ `COLLEGEMAP[].INFO.ENROLLREQ`.
- `normalizeClasses`: chỉ giữ những gì Sundial cần (kỳ, môn, campus, session, hình thức học). Số chỗ và giờ học bị bỏ, vì đó là việc của Schedule Planner.
- `nextScrollId`: lấy `scrollId` để phân trang (dùng ở Step 2).

**Tự kiểm tra:** Vì sao lưu dữ liệu thô rồi mới chuẩn hóa, thay vì chuẩn hóa ngay?

## 4. `src/lib/db/`: nơi lưu dữ liệu thô

- `SnapshotStore` là một **interface**. Code ingestion chỉ biết interface này, không biết Postgres.
- `MemorySnapshotStore`: bản lưu trong RAM, dùng cho test.
- `PrismaSnapshotStore`: bản thật, lưu vào Postgres.
- `paramsKey`: băm (source + tham số đã sắp xếp) thành một khóa, để biết hai lần lưu có phải cùng một request không.
- `prune(keep)`: chỉ giữ `keep` bản mới nhất cho mỗi request. Bản Postgres dùng `ROW_NUMBER() OVER (PARTITION BY ...)`, một window function của SQL.

**Tự kiểm tra:** Giải thích câu SQL trong `prune`. Vì sao phải prune?

## 5. `src/lib/asu/ingest.ts` và `scripts/ingest.ts`: job ingestion

`runIngest`: lấy danh sách subject (hoặc dùng `--subjects`), rồi với mỗi subject gọi `courses`, lưu dữ liệu thô, chuẩn hóa, ghi vào bảng `Course`. Một subject lỗi thì ghi lại rồi chạy tiếp. Cuối cùng in tóm tắt: số subject, số môn, số môn có chuỗi tiên quyết, subject lỗi.

`scripts/ingest.ts` nối `runIngest` với Prisma thật và là thứ GitHub Actions sẽ chạy mỗi đêm.

## 6. `src/lib/checksheet/parseChecksheet.ts`: parser checksheet

Như đã bàn: `tr.subsection-header` là tên nhóm; `tr.checksheet-requirement` là một dòng yêu cầu; `a.ttCourse` là môn (đọc từ `href`); AND gắn chặt hơn OR; mỗi `div.courseListRow` là một lựa chọn trong danh sách.

**Tự kiểm tra:** Hàm `combine` biến `[A, B, C]` với `[AND, OR]` thành gì? (`(A + B) | C`)

## 7. Tests (`npm test`): 18 test, không cần mạng

| File | Kiểm tra gì |
| --- | --- |
| `client.test.ts` | Header đúng, chờ đủ 1,5 s, retry 429 theo `Retry-After`, không retry 404 |
| `normalize.test.ts` | Đọc đúng CSE 240 và chuỗi tiên quyết; 9 section, 3 section ASU Online |
| `ingest.test.ts` | Một subject lỗi không làm hỏng lượt chạy; prune giữ đúng bản mới nhất |
| `checksheet.test.ts` | 27 dòng, 99 tín chỉ, CSE 301, ENG AND/OR, cặp lab CHM 107 + 108 |

Tất cả test dùng **dữ liệu thật** bạn lưu từ ASU, đặt trong `samples/`.

## Việc bạn cần làm để xong Step 1

1. Giải nén, `cp .env.example .env`, `npm install`, `npm run db:up`, `npm run db:migrate` (đặt tên migration là `init`), `npm test`.
2. **Xác nhận endpoint** bằng DevTools trên trang Course Catalog Search:
   - Đường dẫn đầy đủ của request `terms` và `subjects` (tab Headers, *Request URL*). Lưu một response `subjects` vào `samples/subjects-2271.json`.
   - Mở `.../search/courses?refine=Y&campusOrOnlineSelection=A&subject=CSE&term=2271` (không có `catalogNbr`) trên trình duyệt: có trả về toàn bộ môn CSE không, và có `scrollId` không?
   - Sửa `endpoints.ts` và `extractSubjectCodes` nếu khác.
3. Chạy thử: `npm run ingest -- --term 2271 --subjects CSE,MAT`. Mở `npx prisma studio` xem bảng `Course`.
4. Nếu chạy tốt: bỏ `--subjects` để chạy cả trường (khoảng 200+ request, mỗi request cách nhau 1,5 s, mất vài phút).
5. Tạo repo `vwndein/sundial`, push, xem GitHub Actions CI chạy xanh.

Mình không chạy được bước 2–4 vì môi trường của mình không truy cập được API của ASU. Nếu gặp lỗi, gửi mình log hoặc ảnh chụp.
