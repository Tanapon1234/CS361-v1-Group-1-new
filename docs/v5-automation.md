# V5 Automation (#320, #416)

เป้าหมาย: สร้างหรือ deploy ระบบทั้งชุดซ้ำได้จาก repo รวมถึงบนบัญชี AWS ใหม่ที่ว่างเปล่า โดยไม่ต้องจำลำดับหรือพารามิเตอร์ด้วยมือ

## อะไรเป็น Infrastructure as Code

| ส่วน | อยู่ที่ | เครื่องมือ |
|---|---|---|
| VPC ของระบบ: subnet ส่วนตัว 2 AZ, route table (ไม่มี NAT) | `infra/v2/network.yaml` | CloudFormation |
| Aurora PostgreSQL, S3, IAM, log groups | `infra/v2/aws-foundation.yaml` | CloudFormation |
| Cognito user pool และกลุ่ม | `infra/v2/cognito.yaml` | CloudFormation |
| Lambda + API Gateway + VPC endpoints ของ backend | `infra/v2/backend-api.yaml` | CloudFormation |
| Role ที่ GitHub Actions ใช้ deploy (OIDC) | `infra/v2/github-deploy-role.yaml` | CloudFormation |
| Schema ฐานข้อมูล | `database/migrations/*.sql` | `backend/scripts/apply_migrations.py` (บันทึกไฟล์ที่รันแล้วใน `schema_migration`) |
| ข้อมูลตั้งต้น (master data) | `database/seeds/*.sql` | `apply_migrations --seeds` รันครั้งเดียวต่อไฟล์ บันทึกเป็น `seed/<ชื่อ>` |
| อาจารย์ 22 คนจาก V1, เกณฑ์ 2567-r1 และข้อมูลสาธิต | `build/v1/serving/faculties/`, `backend/scripts/*.py` | โหลดผ่าน API ขั้น `data` |
| ลำดับ deploy ทั้งหมด | `scripts/deploy-all.sh` | bash |
| ตรวจทุก PR | `.github/workflows/ci.yml` | GitHub Actions |
| deploy จาก GitHub | `.github/workflows/deploy.yml` | GitHub Actions (กดรันเอง) |
| Frontend | repo นี้ | Vercel build จาก git ส่วนตัวแปรตั้งด้วยขั้น `frontend` |

## ลำดับใน `deploy-all.sh`

0. **preflight** ตรวจก่อนสร้างอะไร: เครื่องมือที่ต้องใช้ (python3, curl, uv, zip, aws), ไฟล์พารามิเตอร์, บัญชี AWS และ region ที่จะ deploy ลง ถ้าตั้ง `EXPECTED_AWS_ACCOUNT` แล้ว credentials เป็นของบัญชีอื่น จะหยุดทันทีโดยไม่สร้างอะไรเลย
1. **network** VPC ของระบบเอง subnet ส่วนตัวสอง AZ (Aurora ต้องมีสอง AZ) และ route table ไม่มี internet gateway และไม่มี NAT เพราะ Lambda ไม่ต้องออก internet: คุยกับ Aurora ใน VPC, ไป Secrets Manager และ S3 ผ่าน endpoint และตรวจ token ของ Cognito ด้วย key ที่ใส่ให้ตอน deploy ทางเข้าจากข้างนอกมีทางเดียวคือ API Gateway
2. **foundation** Aurora, S3, IAM ถ้า `VpcId` และ `PrivateSubnetIds` ในไฟล์พารามิเตอร์ว่าง จะใช้ VPC จากขั้น network ถ้ากรอกไว้จะใช้ค่าที่กรอกเสมอ ระบบที่ deploy อยู่แล้วจึงไม่ย้าย VPC
3. **migrations** schema แล้วต่อด้วย seed (รันเฉพาะไฟล์ที่ยังไม่เคยรัน รันซ้ำได้)
4. **cognito** user pool, กลุ่ม และบัญชีจาก `COGNITO_USERS_CSV`
5. **backend** สร้าง zip ของ Lambda แล้ว deploy API โดย Lambda อยู่ใน VPC (ยกเว้น Aurora แบบ `external-express` ซึ่งไม่มี VPC) ถ้าตั้ง `FRONTEND_ORIGIN` จะใส่ใน CORS ให้
6. **data** (ทำเมื่อตั้ง `LOAD_DATA` เท่านั้น) `lecturers` = นำเข้าอาจารย์ 22 คน, `demo` = เพิ่มเกณฑ์ 2567-r1 รอบประเมิน และใบสาธิต ขั้นนี้เรียกผ่าน API ในนาม admin ด้วย dev header จึงต้องตั้ง `DEV_AUTH_HEADER_ENABLED=true` ระหว่างโหลด
7. **smoke** ตรวจแบบอ่านอย่างเดียว: health, หน้าสาธารณะ, API ปฏิเสธคนที่ไม่ได้ login (401), dev auth เปิดหรือปิดตรงกับที่สั่ง deploy และถ้าเปิดอยู่ ตรวจ endpoint หลักต่อด้วย
8. **frontend** อ่านค่า `BACKEND_API_BASE_URL`, `COGNITO_REGION`, `COGNITO_CLIENT_ID` จาก output ของ stack ถ้ามี `VERCEL_TOKEN` (กับ `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`) จะตั้งค่าบน Vercel ให้ ถ้าไม่มีจะพิมพ์ค่าออกมาให้ไปตั้งเอง

ถ้า dev auth ยังเปิดอยู่ตอนจบ สคริปต์จะเตือนและพิมพ์คำสั่งที่ใช้ปิดให้

## Deploy บนบัญชี AWS ใหม่ (จากเครื่อง)

```bash
aws sts get-caller-identity                     # ตรวจว่าเป็นบัญชีใหม่จริง
cp infra/v2/parameters.dev.example.json infra/v2/parameters.dev.local.json   # VpcId และ subnet เว้นว่างไว้ ขั้น network สร้างให้ (*.local.json ไม่ถูก commit)
cp infra/v2/cognito-users.example.csv infra/v2/cognito-users.local.csv       # อีเมลต้องตรงกับอีเมลอาจารย์ในระบบ จึงจะ login เป็นคนนั้นได้

export FOUNDATION_PARAMS=infra/v2/parameters.dev.local.json
export COGNITO_USERS_CSV=infra/v2/cognito-users.local.csv
export EXPECTED_AWS_ACCOUNT=<เลขบัญชีใหม่ 12 หลัก>
export FRONTEND_ORIGIN=https://<โดเมน vercel>

# 1. ทั้งระบบ พร้อมโหลดข้อมูล (dev auth เปิดชั่วคราว)
LOAD_DATA=demo DEV_AUTH_HEADER_ENABLED=true scripts/deploy-all.sh --dry-run   # ดูก่อน ไม่เรียก AWS
LOAD_DATA=demo DEV_AUTH_HEADER_ENABLED=true scripts/deploy-all.sh

# 2. ปิด dev auth ใช้ Cognito อย่างเดียว
DEV_AUTH_HEADER_ENABLED=false scripts/deploy-all.sh --skip foundation,migrations,cognito,data
```

ครั้งต่อไป deploy เฉพาะที่เปลี่ยนได้ เช่น `scripts/deploy-all.sh --skip foundation,cognito,data` ทุกขั้นรันซ้ำได้: `cloudformation deploy` เป็น idempotent, migration และ seed รันเฉพาะไฟล์ใหม่, การนำเข้าอาจารย์จับคู่ด้วยอีเมล และข้อมูลสาธิตหยุดเองถ้ามีเกณฑ์ 2567-r1 แล้ว

## Deploy จาก GitHub Actions

ตั้งครั้งเดียวต่อบัญชี AWS:

1. `aws cloudformation deploy --stack-name cs361-github-deploy --template-file infra/v2/github-deploy-role.yaml --capabilities CAPABILITY_NAMED_IAM` (ถ้าบัญชีมี GitHub OIDC provider อยู่แล้ว ใส่ `--parameter-overrides CreateOidcProvider=false`)
2. ใน GitHub: Settings → Environments → สร้าง `aws` จำกัดให้ใช้ได้จาก branch `main` และใส่ required reviewers ถ้าต้องการให้ทุกการ deploy รออนุมัติก่อน
3. ตัวแปรของ environment `aws`:
   - `AWS_DEPLOY_ROLE_ARN` = output `DeployRoleArn`
   - `FOUNDATION_PARAMS_JSON` = เนื้อหาไฟล์พารามิเตอร์
   - ไม่บังคับ: `AWS_REGION`, `EXPECTED_AWS_ACCOUNT`, `FRONTEND_ORIGIN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
4. secrets ของ environment `aws` (ไม่บังคับ):
   - `COGNITO_USERS_CSV` = เนื้อหาไฟล์ CSV รวมบรรทัดหัวตาราง
   - `VERCEL_TOKEN`

จากนั้นไปที่ Actions → Deploy → Run workflow บน `main` เลือกขั้นที่ข้าม ข้อมูลที่จะโหลด และสถานะ dev auth ได้ log ของการรันใช้เป็นหลักฐานการ deploy

Role นี้ assume ได้เฉพาะ workflow ของ repo นี้ใน environment `aws` ได้สิทธิ์ `PowerUserAccess` (ทุกบริการยกเว้น IAM) และจัดการ IAM ได้เฉพาะ role ที่ template ของเราสร้างเท่านั้น (`CS361V2*`, `cs361-v2-*`) ไม่มี AWS access key เก็บใน GitHub

## สิ่งที่ยังเป็นขั้นตอนมือ และเหตุผล

| ขั้นตอน | เหตุผล |
|---|---|
| ใช้ VPC ที่มีอยู่แล้วแทน VPC ของระบบ (ไม่บังคับ) | กรอก `VpcId`, `PrivateSubnetIds` ในไฟล์พารามิเตอร์แล้ว `--skip network` เป็นค่าของบัญชีแต่ละทีม ไม่ควรอยู่ใน git |
| Aurora แบบหยุดเองเมื่อว่าง (`MinCapacity` 0) | ประหยัดเมื่อไม่มีคนใช้ แต่ request แรกหลังหยุดช้าราว 15 วินาที migration รอให้ cluster ตื่นเอง ตั้ง 0.5 ถ้าต้องการให้เปิดตลอด |
| บัญชีที่ไม่รองรับ Aurora ปกติ ต้องสร้าง cluster แบบ Express เอง (`AuroraProvisioningMode=external-express`) | CloudFormation สร้างไม่ได้ในบัญชีแบบนั้น ดู `infra/v2/README.md` |
| ฐานข้อมูลที่มีข้อมูลจาก V1 อยู่แล้วต้องรัน `apply_migrations --baseline 001_base` ก่อนครั้งแรก | 001 ถูกรันโดย V1 migration แล้ว (บัญชีใหม่ไม่ต้องทำ) |
| สร้าง project บน Vercel และเชื่อมกับ repo | ทำครั้งเดียวผ่านหน้าเว็บ Vercel หลังจากนั้นขั้น `frontend` ตั้งตัวแปรให้ |
| ปิด dev auth หลังโหลดข้อมูล | คนที่ deploy ต้องยืนยันว่ามีบัญชี Cognito ใช้งานได้ก่อน สคริปต์เตือนและพิมพ์คำสั่งให้ ส่วน smoke ตรวจว่าปิดจริง |
| ตั้ง environment `aws` และตัวแปรใน GitHub | เป็นสิทธิ์ของเจ้าของ repo ทำครั้งเดียว |
| Locust กับระบบบน AWS | ใช้ credits ของทีม ดู `docs/v6-performance.md` |

## สิ่งที่ตรวจแล้วและยังไม่ได้ตรวจ

ตรวจแล้ว (ในเครื่อง ไม่ได้ใช้ AWS):
- **ฐานข้อมูลว่างเหมือนบัญชีใหม่:** `apply_migrations --seeds` รัน 001–018 แล้วต่อด้วย seed ส่วนรันครั้งที่สองขึ้น "Nothing to apply"
- **ขั้น `data`:** รันผ่าน `deploy-all.sh` (ตั้ง `API_BASE_URL` และข้ามขั้นที่ใช้ AWS) กับ backend ที่ชี้ไปฐานข้อมูลนั้น ได้อาจารย์ 22 คน เกณฑ์ 2567-r1 3 รอบ และ 1 สาขา รันซ้ำไม่สร้างข้อมูลซ้ำ
- **smoke กับ backend เดียวกัน:**
  - เปิด dev auth ผ่านครบ 12 ข้อ
  - ปิด dev auth: ผ่าน และยืนยันว่า dev header ถูกปฏิเสธ
  - ลองแบบเปิดอยู่แต่สั่งให้คาดว่าปิด: ตรวจเจอและล้มตามที่ควร
- **`deploy-all.sh --dry-run`:** input ครบ, ขาดไฟล์พารามิเตอร์, `LOAD_DATA` ผิดค่า และโหลดข้อมูลตอน dev auth ปิด แต่ละกรณีแจ้งถูกต้อง
- **lint:** `cfn-lint` ทุก template (รวม `github-deploy-role.yaml`), `actionlint` ทั้งสอง workflow และ `bash -n` ทุก script

ยังไม่ได้ตรวจ:
- รัน `deploy-all.sh` จริงบน AWS (สร้าง resource ที่มีค่าใช้จ่าย) และ workflow Deploy บน GitHub การรันครั้งแรกบนบัญชีใหม่คือการทดสอบจริง ให้เก็บ log ของการรันนั้นไว้เป็นหลักฐาน
- ขั้น `frontend` แบบมี `VERCEL_TOKEN`
