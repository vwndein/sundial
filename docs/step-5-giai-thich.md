# Step 5: giải thích code

Mục tiêu: từ các môn đã học, biết **ô yêu cầu nào đã xong, ô nào còn mở**, rồi xếp **lộ trình từng kỳ** tới khi tốt nghiệp, mỗi môn kèm lý do. Tất cả là hàm thuần (không gọi DB), nên test chạy không cần database, và Bước 6 dùng lại y nguyên trong web.

## 1. `model.ts`, `grades.ts`, `terms.ts`

- `CatalogCourse`: mã, tên, tín chỉ, nhãn GS, cây prerequisite (Bước 4), quy luật mở lớp (Bước 2).
- `StudentRecord`: danh sách **lượt học** (một môn học lại thì có 2 lượt) + `programWords`, tức các từ mô tả ngành của bạn ("Computer Science", "Comp Sci", "Fulton"…), dùng để đọc các mệnh đề kiểu "Computer Science BS major".
- `meetsGrade("D", "C")` = false. D vẫn được tính tín chỉ (`earnsCredit`), nhưng không thỏa ô cần C.
- `nextTerm`: Spring → Fall (bỏ Summer, trừ khi bật Summer).

## 2. `prereqEval.ts`: đã đủ điều kiện học môn này chưa?

Duyệt cây prerequisite với: các môn đã xong (kèm điểm), các môn học cùng kỳ (cho "pre- or corequisite"), số tín chỉ đã có.

- `program`: khớp với `programWords`. "graduate student", "Visiting", "Barrett" luôn là **không** với sinh viên undergrad thường.
- GPA, permission, placement, text: không kiểm tra được, nên **cho qua nhưng ghi chú** để hiện cảnh báo.
- Khi chưa đủ, trả về nhánh cần ít môn nhất (`missing`), để planner biết phải thêm môn nào.

## 3. `audit.ts`: gán môn vào ô yêu cầu

Thứ tự gán: **ô cụ thể trước, ô rộng sau**. Ô chỉ định môn cụ thể (CSE 310) được gán đầu tiên. Sau đó tới danh sách/filter, theo thứ tự chấp nhận ít môn nhất tới nhiều nhất. Nhờ vậy CSE 412 vào ô "412 | 434 | 445" chứ không bị ô "bất kỳ CSE 4xx" lấy mất.

General Studies được gán **riêng**: một môn vừa tính cho ngành vừa tính cho GS, đúng như DARS (BIO 130 cho cả Lab Science lẫn SCIT).

Ô có `minGrade: C` mà môn chỉ được D: ô vẫn mở, kèm ghi chú "CSE 240 was taken with D", và planner sẽ xếp học lại.

Cũng áp dụng `limits` (ví dụ FSE 301 / CSE 484 chỉ một) và `minFromOneArea` (Lab Science 8 + 3) từ file verified.

**Tự kiểm tra:** Nếu gán ô "bất kỳ CSE 4xx" trước ô "412 | 434 | 445", chuyện gì xảy ra với sinh viên chỉ học đúng CSE 412?

## 4. `plan.ts`: lộ trình từng kỳ

**Bước A, cần học gì:**
1. Môn còn thiếu của các ô cụ thể.
2. Ô tín chỉ còn mở (elective, GS): lấy môn bạn chọn (`prefer`) trước; nếu chưa chọn thì **gợi ý** môn có prerequisite gần đủ nhất, mở cả Fall lẫn Spring, và ưu tiên môn **lấp được thêm một nhóm GS khác** (ví dụ một môn vừa GCSI vừa SUST). Không bao giờ tự chọn internship, honors, topics (xx84–xx99).
3. Prerequisite mà các môn được chọn còn thiếu. Môn đã học mà điểm không đủ cho prerequisite thì xếp học lại.
4. Elective tự do cho đủ 120 tín chỉ và 45 tín chỉ upper division.

**Bước B, xếp kỳ:** mỗi kỳ, chọn các môn đã đủ prerequisite, có mở mùa đó, chưa bị hoãn. Ưu tiên môn có **chuỗi phụ thuộc dài nhất** (CSE 240 → 310 → 340 → 485 → 486 phải bắt đầu sớm). Dừng khi đủ số tín chỉ tối đa của kỳ (mặc định 15).

**Lý do của từng môn:** "Required: …", "Retake (earlier: D)", "After CSE 240 (Fall 2027)", "Unlocks CSE 330, CSE 340…", "Offered in fall only." Các cờ (`!`) là chỗ cần hỏi advisor.

**What-if:** cùng một hàm, đổi tùy chọn: `maxCredits` (học quá tải), `includeSummer`, `notBefore` (hoãn môn), `retake` (học lại để nâng điểm, tối đa 1 lần). `compareGraduation` cho biết ngày tốt nghiệp sớm hơn hay muộn hơn.

## 5. Chạy với dữ liệu thật

`data/student.json` (có trong `.gitignore`, không lên GitHub) chứa các môn của bạn theo DARS. `npm run plan` đọc yêu cầu ngành (file verified), catalog, cây prerequisite và quy luật mở lớp từ DB, rồi in audit + lộ trình.

## 6. Lần chạy đầu trên dữ liệu thật (Dec 15): 4 lỗi, đã sửa

| Triệu chứng | Nguyên nhân | Sửa |
| --- | --- | --- |
| Audit đòi ENG 102 dù DARS đã xong | Checksheet ghép (101+102) hoặc (107+108); bạn học 101 + 108 | File verified: (101 hoặc 107) và (102 hoặc 108), hoặc 105 |
| CSE 330/340/355 "cannot meet" | Đáp án viết tay của mình ghi tắt "CS BS or CSE BSE major", không khớp chữ "Computer Science" | Đáp án dùng đúng chữ trong chuỗi; chạy lại `prereq:batch --submit` để lưu lại |
| Gợi ý SER 222 cho CSE 340 | Nhánh của ngành Software Engineering trông "rẻ nhất" | Nhánh của ngành khác bị đánh dấu `blocked`, không bao giờ được gợi ý |
| CSE 486 cần "CPI 485" | "CPI 485 or CSE 485" chọn nhánh đầu | Ưu tiên nhánh dùng môn đã có trong lộ trình |

Bài học: audit/planner chỉ tốt bằng dữ liệu đầu vào. Lỗi nằm ở **dữ liệu của bước trước** (đáp án viết tay, file verified), và chỉ lộ ra khi chạy trên hồ sơ thật.
