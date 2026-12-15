# Step 4: giải thích code

Mục tiêu: biến chuỗi prerequisite (tiếng Anh, viết tay) thành **cây** mà planner kiểm tra được. Có 4.025 chuỗi khác nhau cho 12.711 môn undergrad.

## 1. Vì sao dùng LLM, và vì sao không tin nó ngay

Chuỗi của ASU không theo một ngữ pháp cố định. Ví dụ CSE 240:

> Prerequisite(s): ACO 102 with C or better OR CSE 205 with C or better OR Geographic Information Science major; GIS 222 with C or better OR SCAI graduate student; Credit is allowed for only ACO 240 or CSE 240 OR Visiting University Student

Đọc máy móc (dấu `;` là AND) thì **mọi** sinh viên phải học GIS 222, vô lý. Cách advisor đọc: CSE 205 **hoặc** ACO 102 **hoặc** (ngành GIS **và** GIS 222) **hoặc** sinh viên cao học SCAI. Viết regex cho mọi kiểu câu như vậy là không khả thi. Vì vậy dùng LLM, nhưng kèm 3 lớp kiểm tra:

1. **Schema:** câu trả lời phải đúng cấu trúc (Zod). Sai thì lưu `invalid`, không bao giờ thành dữ liệu.
2. **Eval:** khoảng 70 chuỗi có đáp án viết tay. Prompt phải đạt ≥ 90% khớp hoàn toàn thì mới chạy toàn bộ.
3. **Cờ `ambiguous`:** chỗ nào hiểu được hai cách, model phải nói ra kèm lý do. Planner sẽ hiện "hỏi advisor" cho các môn này.

## 2. `src/lib/prereqs/schema.ts`: cây prerequisite

| Node | Nghĩa |
| --- | --- |
| `course` | môn + điểm tối thiểu + `timing`: `before` (học trước) hoặc `concurrent` (được học cùng kỳ) |
| `allOf` / `oneOf` | AND / OR |
| `standing` | số tín chỉ tối thiểu (sophomore 25, junior 56, senior 87) |
| `program` | ngành, college, loại sinh viên (cao học, visiting...) |
| `gpa`, `placement`, `permission`, `text` | GPA, bài kiểm tra xếp lớp, cần giảng viên đồng ý, phần còn lại |

`creditOnlyOne`: câu "Credit is allowed for only ACO 240 or CSE 240" **không phải** điều kiện, mà nghĩa là chỉ được tính tín chỉ một trong hai môn. Lưu riêng.

`canon()`: viết cây ra dạng chuẩn (bỏ thứ tự, gộp AND lồng AND, bỏ chữ của node `program`...) để so sánh hai cây. `reqHash()`: cùng nội dung thì cùng hash, nên mỗi chuỗi chỉ gọi model một lần.

**Tự kiểm tra:** Vì sao `canon()` bỏ chữ của node `program` mà giữ mã môn?

## 3. `src/lib/prereqs/llm.ts` + `prompt.ts`: gọi model

- Model trả lời bằng cách **bắt buộc gọi một tool** (`record_prereq`), nên luôn ra JSON chứ không ra văn bản.
- Input của tool là **danh sách node phẳng** (`n1` có con `n2, n3`...), không phải cây lồng nhau. Schema phẳng không đệ quy, dễ cho model và cho API. `fromFlat()` dựng lại cây, phát hiện vòng lặp, id lạ, số môn sai dạng (`2O5` có chữ O).
- `PROMPT_VERSION`: sửa prompt thì tăng số này, kết quả cũ thành "cũ" và sẽ được chạy lại.
- Test kiểm tra luôn **ví dụ trong prompt** cũng phải là câu trả lời hợp lệ. Ví dụ sai thì model học theo sai.

## 4. `select.ts`, `evaluate.ts`: chọn và chấm bộ eval

- `pickEvalCandidates`: 20 chuỗi dùng nhiều nhất + chuỗi của các môn CS core + 45 chuỗi ngẫu nhiên với seed cố định (lần nào chạy cũng ra cùng bộ).
- `scoreItem`: khớp hoàn toàn (cây + `creditOnlyOne`), recall/precision của tập môn, cờ ambiguous có trùng không. Lời gọi lỗi tính là sai.

## 5. Ba lệnh

| Lệnh | Việc |
| --- | --- |
| `npm run prereq:export` | Gom chuỗi theo hash, ghi `data/prereq/strings.json` và `data/prereq/eval.json` (ứng viên, `expected: null`) |
| `npm run prereq:eval` | Chạy model trên các mục đã có đáp án, in chỗ sai, báo lỗi nếu < 90% |
| `npm run prereq:batch -- --submit` / `--status` / `--collect` | Gửi Batch API (rẻ 50%), xem tiến độ, lưu kết quả vào bảng `PrereqParse` |

## 6. Thứ tự làm

1. `prereq:export`, gửi `data/prereq/eval.json` cho mình.
2. Mình viết đáp án cho ~70 chuỗi, bạn xem lại vài chuỗi CS mà bạn biết rõ.
3. `prereq:eval`. Dưới 90% thì sửa prompt, chạy lại.
4. `prereq:batch -- --submit --limit 200` thử trước, `--collect`, xem tỷ lệ `invalid`. Ổn thì `--submit` phần còn lại.

## 7. Bộ eval đã có đáp án (prompt p2)

`data/prereq/eval.json` có **81 chuỗi**, mỗi chuỗi kèm đáp án (`expected`). 3 chuỗi được đánh dấu `ambiguous`: AMT 280, DCE 439, EXW 330.

Khi viết đáp án, mình chốt một quy tắc đọc chung, nay đã đưa vào prompt (`PROMPT_VERSION` = `p2`):

- **`OR` viết HOA tách các con đường**; trong một con đường, `;` là AND; `or` viết thường và dấu phẩy là danh sách lựa chọn. Theo quy tắc này, chuỗi CSE 240 **không còn mơ hồ**: (ngành GIS + GIS 222) là một con đường riêng.
- Các kiểu viết tắt (`Prereq(s):`, `Prereqs w/min C:`), điểm ghi ở đầu câu áp dụng cho mọi môn, số cũ hoặc topic trong ngoặc, câu "may not enroll" (không phải điều kiện), điểm Y.

Prompt giờ dùng **2 chuỗi thật không nằm trong bộ eval** làm ví dụ. Có test chặn trường hợp một chuỗi eval lọt vào prompt, vì như vậy thì điểm eval không còn nói lên gì.

## 8. Lần eval đầu (p2): 72,8%, và cách sửa (p3)

Kết quả p2: khớp hoàn toàn 72,8%, recall môn 94,8%, 2 câu trả lời đọc không được. Phần lớn lỗi **nhìn từ chính chuỗi là thấy**:

| Lỗi | Ví dụ |
| --- | --- |
| Bỏ sót môn cuối danh sách | "ENG 101, 105, or 107" → chỉ có 101, 105 |
| Bỏ sót "OR Visiting University Student" | ARC 441, SCN 305 |
| Giữ câu "Credit is allowed…" thành điều kiện | MAT 267, SEA 420 |
| Danh sách node phẳng bị hỏng | id không tồn tại, `nodes` thành chuỗi |

Ba thay đổi:

1. **`check.ts` (không cần model):** lấy mọi mã môn có trong chuỗi (biết mở rộng "ENG 101, 105, or 107", bỏ số trong ngoặc, bỏ "200-level", bỏ câu "may not enroll"). Mỗi môn phải nằm trong cây hoặc trong `creditOnlyOne`. Bộ kiểm tra này chấp nhận cả 81 đáp án viết tay, nên không bao giờ loại nhầm một câu trả lời đúng.
2. **Hỏi lại một lần:** câu trả lời không qua kiểm tra được gửi lại cho model kèm danh sách lỗi. Sai lần hai thì lưu `review`, planner hiện "hỏi advisor".
3. **Cây lồng nhau thay cho danh sách phẳng**, và `cleanTree` tự bỏ các node `text` nói về "credit is allowed" / "may not enroll".

Lỗi **gom nhóm sai** (CSE 230, CSE 340: gắn ngành vào sai con đường) thì bộ kiểm tra không thấy được, vì đủ môn nhưng sai cấu trúc. Lần eval sau sẽ cho biết còn bao nhiêu.
