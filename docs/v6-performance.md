# V6 Performance & Cost: รายงานระดับสาขา (#319, #419)

เลือก critical path หนึ่งเส้นคือ **รายงานสาขา** `GET /api/v3/departments/{id}/report` (FR7, FR8) เพราะเป็น read ที่หนักที่สุด รวมข้อมูลหลายอาจารย์หลายปีการศึกษาในคำขอเดียว

## งานที่ทำและไฟล์ที่แก้

V6 มีสอง issue ชื่อ issue ใช้แท็ก `[PERF]` ไม่ได้ขึ้นต้นด้วย V6

| Issue | PR | merge เข้า develop | ขึ้น main | งาน |
|---|---|---|---|---|
| #319 | #321 | 2026-11-18 | #403 | ทำรายงานสาขาให้เร็วขึ้น และเพิ่ม load test ที่รันซ้ำได้ วัดบนเครื่อง |
| #419 | #420 | 2026-12-03 | #423 | วัดรายงานเดียวกันซ้ำบนระบบที่ deploy บน AWS จริง ไม่แก้โค้ดแอป |

### #319 (PR #321): แก้โค้ดรายงาน

| ไฟล์ | แก้อะไร |
|---|---|
| `backend/app/v3/daos/sql/submission_dao.py` | query ของ `list_department_category_totals` เลือกแค่ 7 คอลัมน์ที่รายงานใช้ แทนการโหลด `Lecturer` ทั้งแถว และ `find_lecturers_with_department_data` รับช่วงปี คืน `(lecturer_id, year)` ใน query เดียว |
| `backend/app/v3/daos/submission_dao.py` | เปลี่ยน signature ของสองเมธอดด้านบนให้ตรงกับ query ใหม่ |
| `backend/app/v3/services/department_service.py` | อ่านผลเป็น tuple แทน entity และเรียกหาอาจารย์ที่มีข้อมูลครั้งเดียวทั้งช่วงปี แทนการวนเรียกทีละปี (SQL ต่อ request 14 เหลือ 10) |
| `backend/tests/v3/unit/services/test_department_service.py` | ปรับ mock ให้ตรงกับรูปแบบใหม่ และเพิ่มเทสต์ของรายการ `missing` แบบ query เดียว |
| `scripts/loadtest/seed.py` (ใหม่) | สร้างและลบข้อมูลทดสอบที่แท็กด้วยอีเมล `loadtest-*` |
| `scripts/loadtest/locustfile.py` (ใหม่) | scenario ของ Locust: รายการ, รายละเอียด, รายงาน, บันทึก สัดส่วนราว 80:20 |
| `docs/v6-performance.md` (ใหม่), `evidence/v6/locust-before_stats.csv`, `evidence/v6/locust-after_stats.csv` | เอกสารนี้และตัวเลขดิบก่อนและหลังแก้ |

API, DTO และ migration ไม่เปลี่ยน ผู้เรียกสองเมธอดของ DAO มีแค่ `DepartmentService`

### #419 (PR #420): วัดบน AWS

| ไฟล์ | แก้อะไร |
|---|---|
| `scripts/loadtest/seed.py` | ใส่และลบข้อมูลผ่าน RDS Data API ได้ (`--cluster-arn`, `--secret-arn`) เพราะ Aurora อยู่ใน VPC ส่วน `--database-url` ยังใช้ได้ |
| `scripts/loadtest/locustfile.py` | ผู้ใช้ที่คำขอแรกถูก throttle ทำงานต่อได้ ไม่หยุดเพราะ `KeyError` |
| `scripts/deploy-all.sh` | `--skip network` ผ่าน preflight ได้เมื่อ stack network มีอยู่แล้ว ก่อนหน้านี้ redeploy เฉพาะ foundation ไม่ได้ |
| `docs/v6-performance.md` | เพิ่มหัวข้อ "วัดบน AWS จริง" และวิธีรันซ้ำบน AWS |
| `evidence/v6/locust-cloud-*` | ตัวเลขดิบของ Locust สี่รอบ: 30 ผู้ใช้ตอน Lambda เย็น, 30 ผู้ใช้ตอนอุ่น, 10 ผู้ใช้, 10 ผู้ใช้ที่ 4 ACU |

นอกจากไฟล์ในรีโป ระหว่างวัดได้เพิ่มเพดาน Aurora ของระบบที่ deploy อยู่เป็น 4 ACU แต่ไฟล์พารามิเตอร์ในเครื่องยังเป็น 2 ถ้า deploy foundation ใหม่โดยไม่แก้ไฟล์นั้น เพดานจะกลับเป็น 2

## วิธีวัด

ข้อมูลทดสอบ: อาจารย์ 400 คนในสาขา CS, ใบภาระงาน 5 ปีการศึกษา (2568-2572), 5 หมวดต่อใบ, ราว 9,000 แถว category total และอาจารย์ 1 ใน 10 ไม่มีข้อมูล (ให้รายการ `missing` มีเนื้อหา) สร้างและลบด้วย `scripts/loadtest/seed.py` ซึ่งแท็กทุกแถวด้วยอีเมล `loadtest-*@loadtest.invalid` จึงลบได้ครบโดยไม่แตะข้อมูลจริง

โหลด: Locust ใน `scripts/loadtest/locustfile.py` ผู้ใช้ 30 คน 60 วินาที ใช้บัญชีทดสอบ 10 บัญชี สัดส่วนอ่านต่อเขียนประมาณ 80:20

| การกระทำ | endpoint | น้ำหนัก |
|---|---|---|
| หน้ารายการ | `GET /submissions?lecturer_id=` | 6 |
| หน้ารายละเอียด | `GET /submissions/{id}` | 5 |
| รายงานสาขา | `GET /departments/{id}/report` | 5 |
| บันทึกข้อมูล | `POST /submissions/{id}/entries` | 4 |

ก่อนและหลังใช้ข้อมูล, เครื่อง, จำนวน worker (1) และ DB เดียวกัน ก่อนแต่ละรอบ seed ใหม่ และโค้ด "ก่อน" รันจาก `develop` ก่อนแก้

## Bottleneck ที่พบ

1. SQL ของรายงานเองเร็ว (`EXPLAIN ANALYZE` ราว 40 ms, ใช้ index ทั้งหมด) จึงไม่ต้องเพิ่ม index
2. query หลักรวมการสร้าง entity ใช้ 97-198 ms ขณะที่ SQL ล้วนใช้ราว 40 ms ส่วนต่างคือการสร้าง object `Lecturer` ทั้งแถว (15 คอลัมน์) ซ้ำให้ทุกแถวของรายงาน ทั้งที่ใช้แค่ `lecturer_id` กับ `name_th`
3. รายการ `missing` ยิง query หนึ่งครั้งต่อปีการศึกษา ในช่วง 5 ปีคือ 5 ครั้ง บน Aurora ผ่าน Lambda ใน VPC แต่ละ round trip แพงกว่าบนเครื่องนี้

## สิ่งที่แก้

- `list_department_category_totals` เลือกเฉพาะ 7 คอลัมน์ที่รายงานใช้ แทนที่จะโหลด entity
- `find_lecturers_with_department_data` รับช่วงปีและคืน `(lecturer_id, year)` ใน query เดียว
- ไม่เปลี่ยน API, DTO หรือ migration และไม่เพิ่ม resource

## ผลก่อน-หลัง

เครื่องเดียวกัน PostgreSQL local (ไม่ใช่ Aurora) รอบละหนึ่งครั้ง ตัวเลขดิบอยู่ใน `evidence/v6/`

| ตัวชี้วัด | ก่อน | หลัง |
|---|---:|---:|
| SQL ต่อ request ของรายงาน | 14 | 10 |
| รายงาน request เดี่ยว (median, warm) | 198 ms | 134 ms |
| รายงานภายใต้ 30 ผู้ใช้ (median / p95) | 1,800 / 2,800 ms | 440 / 1,100 ms |
| รายงาน ค่าเฉลี่ย | 1,732 ms | 497 ms |
| ทุก endpoint รวม (median / p95) | 750 / 2,200 ms | 190 / 780 ms |
| throughput รวม | 13.6 req/s | 19.1 req/s |
| failure | 0 | 0 |

ตัวเลข endpoint อื่นที่เร็วขึ้น (เช่น หน้ารายการ 590 เป็น 140 ms median) ไม่ได้มาจากการแก้โค้ดของ endpoint นั้น แต่เพราะ worker เดียวไม่ต้องใช้ CPU กับรายงานที่หนักอยู่ตลอด นี่คือผลข้างเคียงที่ตรวจสอบได้จากการวัด ไม่ใช่การปรับปรุงเฉพาะ endpoint นั้น

ตรวจความถูกต้อง: response ของรายงานก่อนและหลังเท่ากันทุกแถว (5,000 แถว `rows` และ 310 แถว `missing`) เมื่อไม่นับ `lecturer_id` ที่สุ่มใหม่ทุกครั้งที่ seed

## ผลต่อต้นทุน

- ไม่เพิ่ม resource ไม่เพิ่ม index ไม่เพิ่ม storage
- Lambda คิดตามระยะเวลา x หน่วยความจำ (ตั้งไว้ 1,024 MB) เวลาต่อ request ของรายงานลดราว 32% (198 เหลือ 134 ms) ค่า GB-วินาทีต่อ request ลดตามกันโดยประมาณ
- Aurora Serverless v2 คิดตาม ACU การลด query ต่อ request ลดงานของ DB เล็กน้อย ตัวเลข ACU จริงยังไม่ได้วัด

## ข้อจำกัดและข้อสังเกต

- วัดบน PostgreSQL local ไม่ใช่ Aurora และ Lambda จึงบอกได้เฉพาะการเปลี่ยนแปลงสัมพัทธ์ ยังไม่มี cold start, latency ของเครือข่าย VPC หรือ ACU scaling
- รอบละหนึ่งครั้ง ตัวเลขอาจแกว่งตามเครื่อง ควรรันซ้ำก่อนอ้างตัวเลขเป๊ะ
- ผลจาก AWS จริงอยู่ในหัวข้อ "วัดบน AWS จริง" ด้านล่าง
- พบว่าข้อมูล 9,000 แถวถูกตัดที่ `MAX_REPORT_ROWS = 5000` โดยไม่มีสัญญาณบอกผู้ใช้ ซึ่งทำให้ยอดรวมไม่ครบถ้วนเมื่อสาขาใหญ่ขึ้น ไม่ได้แก้ใน PR นี้ เพราะต้องตัดสินใจเรื่อง pagination หรือการสรุปฝั่ง DB ควรเปิด issue แยก

## วัดบน AWS จริง (#419)

วัดเมื่อ 2026-12-03 บนระบบที่ deploy ด้วย `deploy-all.sh` บนบัญชีใหม่ (#416), region ap-southeast-1

- **ระบบ:**
  - Lambda 1,024 MB อยู่ใน VPC
  - API Gateway HTTP API
  - Aurora Serverless v2 16.15 ตั้ง 0–2 ACU หยุดเองเมื่อว่าง
- **ข้อมูลทดสอบ:**
  - สร้างด้วย `seed.py` ผ่าน RDS Data API: อาจารย์ 400 คน, ใบภาระงาน 1,080 ใบ, category total 5,400 แถว
  - ใช้ 3 ปีการศึกษา (2566–2568) เพราะระบบบน AWS มีรอบประเมินแค่ 3 ปีนี้
  - รายงานคืน 5,000 แถว (ชนเพดาน `MAX_REPORT_ROWS` เหมือนตอนวัดในเครื่อง) และ `missing` 181 แถว
  - ลบออกหมดหลังวัด
- **Locust:**
  - scenario และน้ำหนักเหมือนตอนวัดในเครื่อง
  - ยิงจากโน้ตบุ๊กในไทย ทุกตัวเลขจึงรวม round trip ไป Singapore แล้ว (`/health` ใช้ราว 120 ms)
  - ใช้ dev header เพราะยังไม่มีบัญชี Cognito
- **หลักฐาน:** ตัวเลขดิบอยู่ใน `evidence/v6/locust-cloud-*` ส่วนตัวเลขของ Lambda และ Aurora มาจาก CloudWatch

### ผล

| รอบ | ผู้ใช้ | Aurora สูงสุด | รายงาน p50 / p95 (ms) | ทุก endpoint p50 / p95 (ms) | req/s | ล้มเหลว |
|---|---:|---:|---:|---:|---:|---:|
| ในเครื่อง (หลังแก้, ตารางด้านบน) | 30 | – | 440 / 1,100 | 190 / 780 | 19.1 | 0 |
| AWS ครั้งแรก, Lambda เย็น | 30 | 2 ACU | 1,200 / 2,000 | 140 / 1,800 | 7.5 | 29 (6.6%) |
| AWS, Lambda อุ่นแล้ว | 30 | 2 ACU | 2,600 / 4,300 | 160 / 3,500 | 15.5 | 302 (33%) |
| AWS | 10 | 2 ACU | 1,200 / 1,700 | 100 / 1,400 | 6.1 | 0 |
| AWS, เพดาน Aurora 4 ACU | 10 | 4 ACU | 870 / 1,300 | 96 / 1,200 | 5.7 | 0 |

รอบแรกของ 30 คนมีผู้ใช้หลายคนหยุดทำงานตั้งแต่ต้น เพราะคำขอแรกถูกปฏิเสธ จำนวนคำขอจึงน้อยกว่ารอบที่สอง `locustfile.py` แก้แล้วให้ผู้ใช้ทำงานต่อได้

เรียกรายงานทีละครั้ง 12 ครั้งตอน Lambda อุ่น: ฝั่ง client ส่วนใหญ่ใช้ 0.69–0.78 วินาที ช้าสุด 1.36 วินาที

### สิ่งที่พบ

1. **Lambda ถูกจำกัดที่ 10 ตัวพร้อมกัน** บัญชี AWS ใหม่ได้โควตา concurrency แค่ 10
   - ที่ 30 ผู้ใช้ คำขอที่ล้มเหลวทั้งหมดเป็น 503 จำนวนเท่ากับ `Throttles` ใน CloudWatch พอดี
   - ที่ 10 ผู้ใช้ไม่มีคำขอล้มเหลวเลย
   - ทางแก้คือขอเพิ่มโควตาใน Service Quotas (Lambda concurrent executions) ซึ่งไม่มีค่าใช้จ่าย และไม่ต้องแก้โค้ด
2. **Cold start ช้า** รอบแรกมี cold start 9 ครั้ง
   - init 4.7–6.2 วินาที (เฉลี่ย 5.8)
   - คำตอบแรกของ container ใหม่ใช้ราว 8–9.5 วินาที
   - package มีขนาด 48 MB (แตกออกแล้ว 150 MB) ใช้หน่วยความจำจริงสูงสุด 262 MB
   - ทางที่น่าลอง: ลดสิ่งที่ import ตอนเริ่ม, Lambda SnapStart หรือ provisioned concurrency (อย่างหลังมีค่าใช้จ่ายตลอดเวลา)
3. **Aurora เป็นคอขวดของรายงาน**
   - ที่ 2 ACU CPU ขึ้นถึง 100% แม้มีแค่ 10 ผู้ใช้
   - รายงานช้ากว่าในเครื่อง (p50 1.2 วินาที เทียบกับ 0.44 วินาทีที่ 30 ผู้ใช้) ขณะที่ endpoint อื่นใกล้เคียงกับในเครื่อง
   - เพิ่มเพดานเป็น 4 ACU แล้ว p50 ลดราว 28% และ p95 ลดราว 24% แม้รอบนั้นจะมี cold start 5 ครั้งปนอยู่ด้วย
   - ทางแก้ระยะยาวคือสรุปยอดฝั่ง DB แทนการส่ง 5,000 แถวกลับมา ซึ่งเป็นเรื่องเดียวกับปัญหา `MAX_REPORT_ROWS` ด้านล่าง
4. **ส่วนที่ไม่ใช่รายงานเร็วพอแล้ว** หน้ารายการ หน้ารายละเอียด และการบันทึก มี p50 ราว 75–120 ms รวม round trip แล้ว

### ผลต่อต้นทุน

- **Lambda:** เวลาเฉลี่ยต่อ request ราว 0.27–0.44 วินาทีที่ 1 GB จึงราว 0.3–0.4 GB-วินาทีต่อ request
- **Aurora:** คิดตาม ACU-ชั่วโมง
  - การเพิ่มเพดานเป็น 4 ACU เสียเพิ่มเฉพาะช่วงที่มีโหลดจริง
  - ตอนไม่มีคนใช้ cluster หยุดเองเหลือ 0 ACU
  - ราคาต่อ ACU ให้ดูจากหน้าราคาของ AWS ไม่ได้วัดในงานนี้
- **โควตา Lambda:** การขอเพิ่มไม่มีค่าใช้จ่าย

### ข้อจำกัด

- **วัดรอบละครั้ง** ตัวเลขแกว่งได้ โดยเฉพาะรอบ 4 ACU ที่มี cold start ปน
- **ไม่ได้วัดจากใน AWS** ยิงจากโน้ตบุ๊ก จึงรวม latency ของเครือข่ายจากไทยด้วย
- **ไม่ได้ผ่าน Cognito** ใช้ dev header จึงไม่รวมเวลาตรวจ token
- **ไม่มี "ก่อนแก้" บน cloud** ไม่ได้ deploy โค้ดก่อนแก้ของ #319 เพื่อเทียบ ส่วนก่อนและหลังของการแก้โค้ดยังเป็นตัวเลขจากในเครื่อง

## วิธีรันซ้ำ

```bash
cd backend
uv run python ../scripts/loadtest/seed.py seed --database-url postgresql://USER:PASS@HOST:PORT/DBNAME
uv run --with locust locust -f ../scripts/loadtest/locustfile.py --host http://127.0.0.1:8000 \
  --headless -u 30 -r 10 -t 60s --csv result
uv run python ../scripts/loadtest/seed.py cleanup --database-url postgresql://USER:PASS@HOST:PORT/DBNAME
```

ชี้ `--database-url` ไปที่ฐานข้อมูลพัฒนาหรือทดสอบเท่านั้น ห้ามชี้ไปข้อมูลจริง

บน AWS (Aurora อยู่ใน VPC จึงใส่ข้อมูลผ่าน RDS Data API, API ต้องเปิด dev auth ไว้ระหว่างวัด หรือใช้ `LOADTEST_TOKENS`):

```bash
cd backend
uv run python ../scripts/loadtest/seed.py seed --cluster-arn <DBClusterArn> --secret-arn <DBSecretArn> \
  --year-from 2566 --year-to 2568
LOADTEST_YEAR_FROM=2566 LOADTEST_YEAR_TO=2568 uv run --with locust locust -f ../scripts/loadtest/locustfile.py \
  --host <BackendApiEndpoint> --headless -u 10 -r 10 -t 60s --csv result
uv run python ../scripts/loadtest/seed.py cleanup --cluster-arn <DBClusterArn> --secret-arn <DBSecretArn>
```

ค่า `DBClusterArn`, `DBSecretArn` และ `BackendApiEndpoint` ดูได้จาก output ของ stack foundation และ backend-api
