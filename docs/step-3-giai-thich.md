# Step 3: giải thích code

Mục tiêu: với một **ngành + catalog year** bất kỳ, lấy được danh sách yêu cầu tốt nghiệp ở dạng cây mà máy kiểm tra được. CS 2025 sẽ được đối chiếu với DARS để thành bản "Verified".

## 1. Thử parser trên ngành thứ hai (SCM) và tìm ra 4 lỗi

Parser ở Step 1 chỉ mới chạy trên trang CS. Chạy trên trang Supply Chain Management 2025 (`samples/checksheet-scm-2025.html`) cho ra 4 lỗi:

| Lỗi | Ví dụ | Đã sửa |
| --- | --- | --- |
| Số thập phân | Upper division `50.5` bị đọc thành `5` | Regex nhận cả phần thập phân |
| Tag GS dính vào tên môn | `SCM 300 Global Supply Operations (SUST)` | Bỏ tag khỏi tên. Môn nào thuộc nhóm GS nào thì lấy từ cột `gsGold` trong bảng `Course` |
| Elective theo subject | `PSY Elective` (link `class="elective"`) bị coi là chữ | Thành node `courseFilter` với `subjects: ["PSY"]` |
| **AND không thêm môn** | `PSY Elective AND Social and Behavioral Sciences (SOBE)`, **3 tín chỉ** | Xem phần 2 |

**Tự kiểm tra:** Vì sao phải thử parser trên ngành của **college khác** (CBA chứ không phải CES), chứ không phải một ngành khác cùng college với CS?

## 2. Cái bẫy chính: "PSY Elective AND (SOBE)" là MỘT môn

Đọc máy móc, AND nghĩa là "học PSY elective **và** học một môn SOBE", tức 2 môn. Nhưng cột tín chỉ ghi **3**, tức chỉ 1 môn. Nghĩa đúng: **một môn PSY có nhãn SOBE**.

Tương tự, `Upper Division International Business Course AND (GCSI)`: chọn một môn trong danh sách, và môn đó phải có nhãn GCSI.

Cách xử lý trong `parseChecksheet.ts`:
- Parser giờ duyệt **cả text node** theo đúng thứ tự trên trang (trước đây chỉ duyệt thẻ HTML). Lý do: dòng chữ "(SOBE)" nằm trơ trọi trong ô, không có thẻ bao quanh.
- `classifyText` nhận dạng chữ kết thúc bằng `(ABCD)` là một **nhãn GS**.
- `attachGs`: nếu nhãn GS đứng sau AND và ngay trước nó là một danh sách (`courseList`) hoặc một filter, thì **gắn nhãn vào đó** (`gs: "SOBE"`), không tạo môn mới.

Kết quả: `filter:PSY [SOBE]`, `list:Upper Division International Business Course [GCSI]`.

Bonus: trang CS có `<span>400-Level </span><a class="elective" href="...?subject=CSE&level=400-499">`. Link có sẵn `level=400-499`, nên "400-Level CSE Elective" (12 tín chỉ) giờ tự thành `filter:CSE 400+ <=499`. Không còn dòng nào ở dạng chữ cần viết tay (`needsReview: false` cho cả 2 ngành).

**Tự kiểm tra:** Nếu trang ghi `CSE 205 AND (SCIT)`, `attachGs` làm gì? (Gợi ý: đọc nhánh cuối của hàm.)

## 3. `src/lib/requirements/schema.ts`: định dạng cây dùng chung

Các loại node:

| Node | Nghĩa |
| --- | --- |
| `course` | Một môn cụ thể |
| `allOf` / `oneOf` | Tất cả / một trong các nhánh |
| `courseList` | Chọn từ một danh sách có tên (có thể kèm `gs`) |
| `courseFilter` | Bất kỳ môn nào khớp: subject, level, nhãn GS |
| `text` | Parser không hiểu, nên hiển thị "hỏi advisor" |

Cây này dùng lại ở Step 4 cho prerequisite. Mọi thứ ghi vào DB hoặc file JSON đều được Zod kiểm tra (`checksheetSchema.parse`). Nếu ASU đổi cấu trúc trang, chương trình **báo lỗi ngay** thay vì lưu dữ liệu sai.

## 4. `src/lib/requirements/gsGold.ts`: General Studies Gold

Checksheet chỉ liệt kê 89–99 tín chỉ; phần còn lại là General Studies, nằm ở `catalog.asu.edu/ug_gsr`. Theo trang đó (đọc ngày 14/12/2026): **9 nhóm, 35 tín chỉ**.

| Nhóm | Mã | Tín chỉ |
| --- | --- | --- |
| Humanities, Arts and Design | HUAD | 6 (2 môn) |
| Social and Behavioral Sciences | SOBE | 3 |
| Scientific Thinking in Natural Sciences | SCIT | 8 (2 môn, có lab) |
| Quantitative Reasoning | QTRS | 3 |
| Mathematics | MATH | 3 |
| American Institutions | AMIT | 3 |
| Governance and Civic Engagement | CIVI | 3 |
| Global Communities, Societies and Individuals | GCSI | 3 |
| Sustainability | SUST | 3 |

Một môn có thể vừa tính cho ngành vừa tính cho GS. Ví dụ ECN 211 (SOBE) nằm trong Business Skills của SCM. Việc tính trùng này để Step 5 (matching) xử lý.

**Chưa chắc:** mã `HUAD` và `AMIT` không xuất hiện trên 2 checksheet mình có. Bạn kiểm tra bằng DB (lệnh ở phần "Chạy thử").

## 5. `src/lib/programs/programs.ts`: danh sách ngành và mã college

- `parseSitemap(xml)`: lọc các URL `/bachelors/major/{campus}/{PLAN}/{slug}` trong `sitemap.xml`. Bỏ minor và thạc sĩ, mỗi ngành giữ một lần.
- `collegeFromMajorPage(html, plan)`: tìm link `/checksheet/{năm}/{COLLEGE}/{PLAN}` trên trang ngành để lấy mã college.

## 6. `src/lib/requirements/getRequirements.ts`: lấy yêu cầu theo thứ tự ưu tiên

1. **File verified** `data/requirements/{PLAN}-{YEAR}.json`: bản đã đối chiếu DARS, commit vào git.
2. **Cache trong DB** nếu lấy chưa quá 7 ngày.
3. **Lấy mới**: tìm mã college (DB, nếu chưa có thì đọc trang ngành), tải checksheet, lưu HTML thô vào `RawSnapshot`, parse, lưu vào bảng `RequirementSet`.

Hai lớp bảo vệ: nếu trang trả về **plan code hoặc catalog year khác** với yêu cầu (bị redirect sang năm mới nhất, hoặc trang lỗi), hàm báo lỗi và **không lưu**.

Hàm nhận `store`, `snapshots`, `degrees` từ bên ngoài (dependency injection). Nhờ vậy test chạy bằng store trong bộ nhớ và trang HTML mẫu, không cần mạng hay database.

`AsuClient` có thêm `getText()` cho trang HTML. Dùng chung luật lịch sự: 1,5 giây/request, chờ lại khi gặp 429/5xx.

## 7. Database: 2 bảng mới

- `Program`: plan, campus, slug, title, college.
- `RequirementSet`: khóa (plan, catalogYear); cây lưu ở cột `sheet` (JSON).

## 8. Test: 53 test (thêm 20)

- `checksheet-scm.test.ts`: header, 33 dòng / 89 tín chỉ, PSY + SOBE là một môn, GCSI gắn vào danh sách, bỏ tag GS khỏi tên.
- `checksheet.test.ts`: thêm header CS, filter 400-level, Lab Science [SCIT].
- `programs.test.ts`: sitemap, mã college.
- `getRequirements.test.ts`: luồng đầy đủ, cache 7 ngày, từ chối sai năm, ưu tiên file verified, GS Gold 35 tín chỉ.

## Chạy thử (máy bạn)

- `npm run programs`: một request tới sitemap. Xem có bao nhiêu ngành.
- `npm run requirements -- --plan BASCMBS --year 2025`: **không** truyền `--college`, để thử đọc mã college từ trang ngành. Nếu báo "No checksheet link on the major page", gửi mình log đó.
- `npm run requirements -- --plan ESCSEBS --year 2025 --write-verified`: tạo `data/requirements/ESCSEBS-2025.json` để đối chiếu DARS.
