# EcoQuest — Play Today, Save Tomorrow

เว็บไซต์ Gamification ด้านการประหยัดพลังงานและลดคาร์บอนฟุตพริ้นท์ พัฒนาสำหรับการแข่งขัน **Mini Hackathon Click Camp 17** ในหัวข้อ *Sustainable Energy for the Future* (โจทย์จากการไฟฟ้าฝ่ายผลิตแห่งประเทศไทย — กฟผ.)

แนวคิดหลัก: **Discover → Action → Reward → Impact**

---

## ทดลอง EcoQuest Space

บน Windows ที่มี Node.js และ uv ให้เปิด `run-next.bat` แล้วเข้า http://127.0.0.1:3000 เมื่อทั้งสองเซิร์ฟเวอร์พร้อม ใช้ `npm ci` ใน web หากเพิ่งอัปเดต dependencies โดยสคริปต์ predev และ prebuild จะนำไฟล์ OCR จาก npm ไปไว้ใน public/ocr

- หน้าหลักใช้ภาพจาก EcoQuest-Space-8.pdf กด “เล่นเลย” แล้วลากคูเอสไปทางซ้ายล่าง ปล่อยให้วิถีผ่านสวิตช์ หรือใช้ปุ่มลูกศรและ Enter ดาวทั้ง 3 ด่านเป็นคะแนนเกมเท่านั้น
- หน้า /scan เลือกอ่านฉลากและอัปโหลด `tests/fan-label.png` ซึ่งเป็นป้ายจำลองสำหรับทดสอบ ควรเห็นพัดลม 50 W เมื่อเลือก 8 ชั่วโมงต่อวัน 1 เครื่อง และ 5 บาทต่อหน่วย จะได้ 12 kWh หรือ 60 บาทต่อเดือน
- หากไม่ได้ตั้งคีย์ Vision เบราว์เซอร์ใช้ Tesseract.js อ่านข้อความอังกฤษและตัวเลขจากภาพหลังเซิร์ฟเวอร์ตรวจไฟล์ ระบบนี้ต้องเห็นข้อความชัด เช่น 50 W หรือ 360 kWh/year ยืนยันด้วยตาเสมอ สำหรับการจำแนกรูปวัตถุทั่วไปต้องเปิด Vision
- การบันทึกลงห้องและสมุด EcoDex เป็นคนละขั้นตอน เลือกบันทึกและดูแผนเพื่อลองลดเวลาตามตัวเลื่อน หรือเพิ่มหลายเครื่องแล้วถาม AI Coach ว่า “อยากลดค่าไฟ 300 บาทต่อเดือน” เพื่อรับแผนทั้งห้อง
- หน้า /room ใช้แผนแบบกำหนดกติกาใน backend/room.py เรียงเครื่องตามค่าไฟ เลือกเครื่องที่ลดเวลาได้ แผนอัตโนมัติลดไม่เกิน 25% หรือ 2 ชม. ต่อวันต่อรายการ ส่วนตัวเลื่อนให้กำหนดเวลาเอง รายการแบบรายปีและต่อรอบใช้จำลองได้เท่านั้น
- ภารกิจส่วนตัว 7 วันแยกจากภารกิจประจำวัน รับ 20 XP เมื่อยืนยันครบทุกข้อวันละครั้ง และ 100 XP เมื่อครบ 7 วันติด ผลอยู่ในกลุ่มประมาณการ แผนยึดข้อมูลตอนเริ่ม หากเปลี่ยนเครื่องให้สร้างแผนใหม่ ระวังการรายงานพฤติกรรมซ้ำกับภารกิจอื่น
- ข้อมูลห้องผูกกับเซสชันในเบราว์เซอร์ ระบบทีมใช้รหัสเชิญ สมาชิกเห็นชื่อ XP และจำนวนวันในแผนปัจจุบันเท่านั้น ระวังการแชร์รหัส
- ฐานข้อมูล SQLite สร้างตารางอัตโนมัติ หากจัดการ Supabase ผ่านไฟล์ migration ใช้ 0002_room.sql ต่อจาก 0001
- ภาพและฟอนต์ใน web/public/assets มาจากสไลด์และไฟล์เดิมของโปรเจกต์ มีใบอนุญาต Noto Sans Thai และ Nunito อยู่ในโฟลเดอร์เดียวกัน

## จุดเด่นของระบบ

1. **Mobile-First Game Adventure UI** — ออกแบบหน้าจอ 320–430px เป็นหลัก พร้อม Responsive บน Tablet และ Desktop มาสคอตนก 2.5D "น้องคูเอส" เกาะลอยฟ้าพลังงานสะอาด และไอคอนจาก Lucide Icons (ไม่ใช้ Emoji เป็นไอคอนหลัก)
2. **ฐานข้อมูลจริงจาก กฟผ. 100%** — นำเข้าข้อมูล CSV ทั้ง 4 ไฟล์เข้า SQLite แบบ Idempotent (รองรับ UTF-8 BOM และไม่สร้างข้อมูลซ้ำ) ไม่มี Mock Data และไม่ให้ AI แต่งตัวเลขเอง
3. **Daily Quest System** — AI Agent เลือกภารกิจวันละ 6 ภารกิจ (Discovery / Knowledge / Action) ให้เลือกทำ 3 จาก 6 ภารกิจ ปรับตามเครื่องใช้ไฟฟ้าของผู้ใช้ (ไม่มีแอร์ → ไม่เสนอภารกิจแอร์) เปลี่ยนฟรีได้ 2 ครั้ง/วัน โบนัส +30 XP เมื่อทำครบ 3 และมี Action Quest อย่างน้อย 1 ภารกิจ รีเซ็ตเวลา 00:00 น. (Asia/Bangkok)
4. **AI Scanner & EcoDex** — เปิดกล้องหลังมือถือด้วย `getUserMedia` (รองรับไฟฉายและอัปโหลดรูปสำรอง) AI Vision ส่งผลเป็น Structured JSON ตรวจสอบกับฐานข้อมูล กฟผ. แบบเข้มงวด (หากไม่พบรุ่นจะแจ้ง `"ไม่พบข้อมูลรุ่นนี้ในฐานข้อมูล"`) และรองรับ 27 หมวดฉลากเบอร์ 5
5. **Anti-Cheat System** — จำกัด Discovery XP 10 XP/วัน ตรวจสอบภาพซ้ำด้วย SHA-256 + Perceptual Hash (dHash) ป้องกันการส่งซ้ำด้วย Unique Constraints + Idempotency Key และ Rate Limit พร้อมบันทึก XP Transaction Ledger และแยกระดับหลักฐาน (`DISCOVERED`, `SELF_REPORTED`, `PHOTO_SUPPORTED`, `BILL_RECORDED`)
6. **Deterministic Eco Impact Calculator & Impact Dashboard** — คำนวณด้วย Python เท่านั้น อ่านค่า `0.475 kgCO2eq/kWh` และ `5 บาท/kWh` จาก CSV 3 โดยตรง แยกผลกระทบ 3 กลุ่ม (`POTENTIAL`, `ESTIMATED`, `METER_BILL`) ไม่นำมาบวกซ้ำ
7. **Monthly Energy Challenge** — รองรับกรอกเอง ถ่ายมิเตอร์ หรืออัปโหลดบิล (ไม่จัดเก็บ PII เช่น ชื่อ ที่อยู่ หรือหมายเลขผู้ใช้ไฟฟ้า) เปรียบเทียบด้วยค่าเฉลี่ยต่อวัน ให้รางวัลสูงสุดระดับเดียวต่อรอบบิล (`5% = 100 XP`, `10% = 200 XP`, `15% = 300 XP`) เฉพาะหลักฐานที่ตรวจสอบได้
8. **Eco Coach** ค้นข้อมูลจาก SQLite และคำนวณในเว็บก่อน ใช้ Gemini เป็นตัวช่วยเมื่อข้อมูลไม่พอและตั้งค่า AI_PROVIDER=gemini
9. **หน้า `/demo-impact` สำหรับกรรมการ** — วิเคราะห์ศักยภาพการประหยัดไฟจากชุดข้อมูล 30 ครัวเรือนตัวอย่าง (390 อุปกรณ์) โดยไม่บวกข้อมูลครัวเรือนซ้ำ พร้อมกราฟ Chart.js

---

## โครงสร้างโปรเจกต์

```text
webcc17/
├── data/                       # ไฟล์ CSV ต้นฉบับจาก กฟผ. (UTF-8 BOM)
├── backend/                    # FastAPI REST API-only (SQLite / Supabase Postgres)
│   ├── config.py               # โหลด .env, กฎเกม, และรองรับ Vercel (/tmp)
│   ├── database.py             # SQLite + Supabase PostgreSQL (SQLAlchemy + psycopg)
│   ├── models.py               # ตารางฐานข้อมูลครบทั้ง 23 ตาราง
│   ├── csv_importer.py         # สคริปต์ Import CSV แบบ Idempotent
│   ├── calculator.py           # Deterministic Python Eco Impact Calculator
│   ├── anti_cheat.py           # SHA-256, Perceptual dHash, Rate Limit, XP Ledger
│   ├── agent_tools.py          # AI Agent Tools ทั้ง 11 ตัว
│   ├── ai_service.py           # Gemini / OpenAI / Local Grounded Agent & Vision OCR
│   ├── mission_service.py      # Daily Quests, Swap, Streak, Bonus, Achievements
│   ├── demo_impact.py          # วิเคราะห์ 30 ครัวเรือนตัวอย่าง (CSV 2)
│   ├── schemas.py              # Pydantic Schemas
│   └── main.py                 # FastAPI API Entrypoint (Vercel: backend.main:app)
├── web/                        # Next.js 15 Frontend (App Router + TypeScript + Tailwind v4)
│   ├── public/assets/          # ภาพมาสคอตนกและเกาะพลังงาน 2.5D
│   ├── src/app/                # /, /quests, /scan, /ecodex, /impact, /profile, /demo-impact
│   ├── src/components/         # AppShell, Onboarding, CoachDrawer, RewardModal, Charts
│   ├── src/lib/                # api.ts, types.ts, format.ts
│   └── next.config.ts          # Proxy /api/* -> FastAPI Backend
├── supabase/migrations/        # 0001_ecoquest_schema.sql (23 ตาราง + View + RLS)
├── scripts/init_db.py          # CLI สร้างฐานข้อมูลและนำเข้า CSV
├── tests/test_ecoquest.py      # Automated QA Test Suite (pytest)
├── pyproject.toml              # ตั้งค่า Vercel entrypoint = "backend.main:app"
├── requirements.txt
├── .env                        # ค่า config ฝั่ง Backend (ถูก .gitignore กันไม่ขึ้น Git)
├── .gitignore
└── run-next.bat                # ตัวเปิด FastAPI (:8000) + Next.js (:3000) พร้อมกัน
```

---

## วิธีติดตั้งและรันบน Windows (รองรับเครื่องที่ติดสิทธิ์ Admin!)

โปรเจกต์นี้รองรับการใช้งานบนคอมพิวเตอร์ห้องปฏิบัติการ/ค่ายที่ **ไม่มีสิทธิ์ Administrator**:

1. **ไม่ต้องติดตั้ง Python ลง System / ไม่ต้องแก้ PATH:** เครื่องนี้มี Python ติดมากับ Thonny (`C:\Program Files\Thonny\python.exe`) และโปรเจกต์สร้าง Virtual Environment ไว้แล้วที่ `d:\webcc17\.venv\` (ใช้สิทธิ์ผู้ใช้ทั่วไปบนไดรฟ์ `D:` ได้ทันที)
2. **เปิดเซิร์ฟเวอร์แบบคลิกเดียว:** ดับเบิลคลิกไฟล์ `run-next.bat` (จะแสดงทั้ง URL Localhost และ IP วง Wi-Fi ให้อัตโนมัติ)
3. **กรณีย้ายไปเครื่องอื่นที่ไม่มีสิทธิ์ Admin และไม่มี Thonny:**
   - ดาวน์โหลด **Python Windows Embeddable Package (.zip)** จาก `python.org` แตกไฟล์ไว้ในโฟลเดอร์ส่วนตัว เช่น `D:\python-embed\` (ไม่ต้องรัน installer)
   - หรือใช้ **uv** แบบ standalone ใน user folder (`%USERPROFILE%\.local\bin`) แล้วสร้าง `.venv` ภายในโปรเจกต์
4. **กรณี Firewall ของโรงเรียน/ค่ายบล็อกพอร์ต 8000 หรือเปิดกล้องมือถือผ่าน HTTPS ไม่ได้:**
   - ใช้ไฟล์เดียวไม่ต้องติดตั้ง (No Admin) เช่น **`cloudflared.exe tunnel --url http://localhost:8000`** จะได้ลิงก์ `https://....trycloudflare.com` ที่เปิดจากมือถือได้ทันทีและรองรับ `getUserMedia` กล้องหลังเต็มรูปแบบ!
   - หรือใช้ **VS Code → Ports → Forward a Port (8000)** ตั้ง Visibility เป็น Public เพื่อรับลิงก์ HTTPS ชั่วคราว

### คำสั่งติดตั้งและรัน (PowerShell ไม่ใช้ Admin)

### 1. เตรียม Python Virtual Environment
> **หมายเหตุ:** หากเครื่องนี้ติดตั้ง Python ไว้ใน Thonny (`C:\Program Files\Thonny\python.exe`) หรือ Python ทั่วไป สามารถใช้ได้ทั้งคู่ (โปรเจกต์นี้สร้าง `.venv` ไว้พร้อมใช้งานแล้ว)

```powershell
# กรณีสร้าง .venv ใหม่จากศูนย์
python -m venv .venv
# หรือใช้ Python ของ Thonny:
# & "C:\Program Files\Thonny\python.exe" -m venv .venv

.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 2. ตั้งค่าไฟล์ `.env` (สำหรับเปิดใช้ AI Vision & Tool Calling เต็มรูปแบบ)
เปิดไฟล์ `.env` (สร้างเตรียมไว้ให้แล้วและอยู่ใน `.gitignore`) แล้วเติม API Key ของคุณ:

ตัวอย่างค่าใน `.env`:
```env
AI_PROVIDER=auto
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
# หรือใช้ OpenAI-compatible:
# OPENAI_API_KEY=your_openai_key_here
# OPENAI_MODEL=gpt-4o-mini
```

### การอ่านภาพและ Eco Score

เบราว์เซอร์อ่านอักษรไทยและอังกฤษด้วย Tesseract และส่งภาพกับค่าที่อ่านได้ไปยังเซิร์ฟเวอร์ EcoQuest เพื่อตรวจสอบ หากระบุประเภทได้จากข้อความหรือรุ่นที่ตรงกับฐานข้อมูลเพียงรายการเดียว และพบ W หรือ kWh/ปี จะใช้ค่านั้นโดยไม่เรียก Gemini บิลต้องมีข้อความระบุหน่วยที่ใช้ชัดเจน หากข้อมูลไม่พอ ภาพอาจถูกส่งต่อให้ Gemini เมื่อเปิดใช้งาน ควรปิดข้อมูลส่วนตัวก่อนอัปโหลดและตรวจตัวเลขก่อนบันทึก เลือกกรอกเองได้เสมอ

Eco Score เป็นคะแนนแนะนำของเว็บต่อเครื่อง ใช้ข้อมูลทั้งเครื่องและครัวเรือน ไม่ใช่การรับรองฉลากเบอร์ 5

- 40 คะแนน ใช้สัดส่วนค่าอ้างอิง CSV 3 ต่อค่าจริงในหน่วยเดียวกัน ต้องเลือกเครื่องขนาดใกล้เคียงก่อน
- 30 คะแนน ใช้สัดส่วนมัธยฐานชั่วโมงจาก CSV 2 ต่อชั่วโมงใช้งานต่อวัน ยกเว้นเครื่องเปิดต่อเนื่องและกลุ่มที่มีตัวอย่างน้อยกว่า 3 รายการ
- 20 คะแนน เทียบหน่วยเฉลี่ยต่อวันของ 2 รอบบิลล่าสุดที่ยืนยัน ลดลง 10% ได้เต็ม
- 10 คะแนน นับวันที่ลงมือทำภารกิจใน 7 วันล่าสุด วันละหนึ่งครั้ง

แต่ละข้อได้ตั้งแต่ศูนย์ถึงคะแนนเต็ม รวมเฉพาะข้อที่วัดได้แล้วปรับเป็น 100 หากประเมินสองข้อแรกไม่ได้ทั้งคู่ ระบบจะยังไม่แสดงคะแนนรวม ควรเทียบคะแนนที่มีเกณฑ์ครบเหมือนกัน

### 3. นำเข้าข้อมูล CSV และเริ่มต้นฐานข้อมูล
```powershell
.\.venv\Scripts\python.exe scripts\init_db.py
```

### 4. เปิดใช้งานเว็บไซต์
```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```
หรือดับเบิลคลิกไฟล์ `run-next.bat`

เปิดใช้งานได้ที่:
- หน้าหลัก: `http://localhost:8000`
- หน้าวิเคราะห์ 30 ครัวเรือนสำหรับกรรมการ: `http://localhost:8000/demo-impact`
- เอกสาร API (Swagger): `http://localhost:8000/docs`

---

## วิธีเปิดทดสอบผ่านมือถือ

1. เชื่อมต่อคอมพิวเตอร์และมือถือบน **Wi-Fi วงเดียวกัน**
2. ดู IP เครื่องคอมพิวเตอร์ด้วยคำสั่ง `ipconfig` (เช่น `192.168.1.25`)
3. เปิดเบราว์เซอร์บนมือถือไปที่ `http://192.168.1.25:8000`
4. **ข้อสำคัญเรื่องกล้องมือถือ:** เบราว์เซอร์มือถือบังคับให้ `getUserMedia` ใช้บน **HTTPS หรือ localhost** เท่านั้น หากเข้าผ่าน IP แบบ HTTP ปุ่มอัปโหลดรูปจะยังใช้งานได้ทันที หรือสามารถทำ Tunnel HTTPS ชั่วคราว (เช่น Cloudflare Tunnel / ngrok) เพื่อทดสอบเปิดกล้องจริงบนมือถือได้

---

## โครงสร้าง Next.js (`web/`) + FastAPI API-only (`backend/`)

โปรเจกต์ใช้ **Next.js 15 (`web/`)** เป็นหน้าเว็บหลักเพียงตัวเดียว เชื่อมกับ **FastAPI API-only (`backend/`)**:
- **Frontend:** **Next.js 15 (App Router + TypeScript + Tailwind CSS v4 + Lucide React + Chart.js)** ในโฟลเดอร์ `web/`
- **Backend:** **FastAPI + SQLite / Supabase PostgreSQL** (`:8000`) เชื่อมผ่าน Next.js `rewrites` (`/api/*` → `${FASTAPI_URL}/api/*`) จึงไม่ติดปัญหา CORS และไม่เปิดเผย API Key ฝั่ง Frontend
- **Portable Node.js (ไม่ใช้ Admin):** ติดตั้ง Node.js `v22.24.0` LTS แบบ ZIP ไว้ที่ `D:\tools\node` (ตรวจ SHA-256 แล้ว) และเพิ่มลงใน User PATH เรียบร้อย
- **เปิดใช้งานคลิกเดียว:** ดับเบิลคลิก [run-next.bat](run-next.bat) แล้วเปิด:
  - Next.js UI: `http://localhost:3000`
  - หน้าวิเคราะห์ 30 ครัวเรือนสำหรับกรรมการ: `http://localhost:3000/demo-impact`
  - FastAPI Swagger Docs: `http://localhost:8000/docs`
- **Deploy บน Vercel (แยก 2 โปรเจกต์จาก Repo เดียว):**
  1. **Backend FastAPI:** Root Directory เว้นว่าง (ใช้ `pyproject.toml` → `backend.main:app`) + ตั้ง `DATABASE_URL` เป็น Supabase Postgres URI
  2. **Frontend Next.js:** Root Directory = `web` + ตั้ง `FASTAPI_URL=https://<url-backend-vercel>`

---

## การเชื่อมต่อ Supabase PostgreSQL (`ecoquest-db`)

สร้างโปรเจกต์ Supabase แยกต่างหากเรียบร้อยแล้ว (ไม่กระทบโปรเจกต์เดิม `fahfon-db`):
- **Project Name:** `ecoquest-db` (`ref: nshalaapmfybkqyvatdu`, region: `ap-southeast-1`)
- **API URL:** `https://nshalaapmfybkqyvatdu.supabase.co`
- **Schema Migration:** [0001_ecoquest_schema.sql](supabase/migrations/0001_ecoquest_schema.sql) (23 ตาราง + view `v_demo_household_summary` แบบ `security_invoker = true` + เปิด RLS ครบทุกตาราง)
- **RLS & ความปลอดภัย:**
  - ตารางข้อมูลอ้างอิง กฟผ. (`egat_knowledge`, `egat_households`, `egat_appliances`, `egat_carbon_factors`, `egat_products`, `missions`, `achievements`, `v_demo_household_summary`) เปิด **Read-Only** (`SELECT`) ให้ `anon` / `authenticated`
  - ตารางข้อมูลผู้ใช้ (`users`, `user_profiles`, `xp_transactions`, `energy_records`, `chat_messages`, ฯลฯ) และเฉลยควิซ (`quiz_questions`) เปิด RLS และ **ปิดการเข้าถึงตรงจาก Client Key** (`REVOKE ALL`) ให้เข้าถึงผ่าน FastAPI Backend เท่านั้น
- **สลับ Backend จาก SQLite ไปใช้ Supabase Postgres:**
  1. เปิด Supabase Dashboard → **Connect → Session pooler (URI)** เพื่อคัดลอก Connection String (ใส่รหัสผ่าน DB)
  2. นำไปใส่ในไฟล์ `.env`:
     ```env
     DATABASE_URL=postgresql+psycopg://postgres.nshalaapmfybkqyvatdu:<DB_PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
     ```
  3. รันสคริปต์นำเข้า CSV ทั้ง 4 ไฟล์ (`egat_appliances` 390 แถว และ `egat_knowledge` 1,272 แถว พร้อมส่วนที่เหลือครบทุกตารางแบบ Idempotent):
     ```powershell
     .\.venv\Scripts\python.exe scripts\init_db.py
     ```
  4. รีสตาร์ทเซิร์ฟเวอร์ — FastAPI จะทำงานบน Supabase PostgreSQL ทันที (รองรับทั้ง Session Pooler พอร์ต `5432` และ Transaction Pooler พอร์ต `6543`)

---

## รายการข้อมูล กฟผ. ที่นำมาใช้ในแต่ละฟีเจอร์

| ไฟล์ข้อมูล | จำนวนข้อมูลที่นำเข้า | ฟีเจอร์ที่ใช้งาน |
| --- | ---: | --- |
| `idea1-energy-saving-assistant.csv` | 1,038 แถว | AI Coach RAG, AI Recommendation Card, คำอธิบายภารกิจและควิซ, แหล่งอ้างอิง กฟผ. |
| `idea2-electricity-usage-agent.csv` | 30 ครัวเรือน / 390 อุปกรณ์ | วิเคราะห์เครื่องใช้ไฟฟ้า, EcoDex (รวมรุ่นทางเลือกจริงเช่น `SAIJO DENKI`, `MITSUBISHI ELECTRIC`, `MITSUBISHI HEAVY`, `HAIER`), แผนลดค่าไฟ, หน้า `/demo-impact` |
| `idea3-carbon-footprint.csv` | 158 แถว | ค่าคงที่ `0.475 kgCO2eq/kWh` และ `5 บาท/kWh` แบบ Dynamic, Eco Impact Calculator, ค่าเริ่มต้นกำลังไฟเครื่องใช้ไฟฟ้า, ค่าสัมประสิทธิ์รีไซเคิล |
| `idea4-kids-clean-energy-chatbot.csv` | 234 แถว | คลังความรู้พลังงานสะอาด, คำถามควิซ Knowledge Quest, คำอธิบายและแหล่งอ้างอิงหลังทำควิซ |

---

## ผลการทดสอบอัตโนมัติ (QA Report)

รันชุดทดสอบด้วยคำสั่ง:
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_ecoquest.py -v
```

ผลการทดสอบทั้งหมด **12/12 PASSED**:
- Import CSV ครบทุกไฟล์ (1,038 / 30 ครัวเรือน 390 อุปกรณ์ / 158 / 234) และรันซ้ำได้โดยได้ 0 duplicates
- สูตรคำนวณ QA ตัวอย่าง 1 (`1000W`, ลด `1 ชม.`, `1 เครื่อง`): `1.0 kWh`, `0.475 kgCO2eq`, `5.0 บาท`
- สูตรคำนวณ QA ตัวอย่าง 2 (`300 kWh/30 วัน` → `250 kWh/30 วัน`): ลด `50.0 kWh`, `16.67%`, `23.75 kgCO2eq`, `250.0 บาท` และแสดงผลติดลบตามจริงเมื่อใช้ไฟเพิ่ม
- การวิเคราะห์ `/demo-impact` จาก 30 ครัวเรือน ไม่นับซ้ำแถว (`41,223.0 kWh/ปี`, `206,120.0 บาท/ปี`, `19,580.9 kgCO2eq/ปี`, `77` รายการที่มีทางเลือก)
- กฎไม่แนะนำภารกิจแอร์ให้ผู้ใช้ที่ไม่มีแอร์
- กฎเปลี่ยนภารกิจฟรีสูงสุด 2 ครั้ง/วัน และห้ามเปลี่ยนภารกิจที่สำเร็จแล้ว
- กฎป้องกัน XP ซ้ำ, Discovery Cap 10 XP/วัน, Perceptual/SHA-256 Duplicate Image Detection, โบนัสประจำวัน +30 XP (ต้องมี Action Quest อย่างน้อย 1 ภารกิจ)
- การแจ้ง `"ไม่พบข้อมูลรุ่นนี้ในฐานข้อมูล"` เมื่อพบรุ่นที่ไม่มีใน DB และจับคู่ `exact_model` เมื่อตรงกับรุ่นจริงใน CSV 2
- กฎ Monthly Energy Challenge: การกรอกเอง (`SELF_REPORTED`) ไม่ได้รับรางวัล 300 XP อัตโนมัติ, หลักฐานบิล (`BILL_RECORDED`) รับระดับสูงสุดครั้งเดียวต่อรอบบิล
- AI Agent เรียก Tools จริงตามคำถามตัวอย่างครบทั้ง 4 รูปแบบ และแยกข้อมูลระหว่างผู้ใช้แต่ละคนชัดเจน

---

## ข้อจำกัดที่ยังเหลืออยู่

1. **ข้อมูลรุ่นผลิตภัณฑ์เบอร์ 5 รายรุ่น:** ปัจจุบันมีหมวดผลิตภัณฑ์ครบ 27 หมวดใน EcoDex แต่ข้อมูลระดับรุ่น/ยี่ห้อที่ยืนยันแล้วดึงมาจากคอลัมน์ `label5_alternative` ใน CSV 2 (รุ่นที่ยังไม่มีใน CSV 2 ต้องเชื่อมฐานข้อมูลจาก `https://labelno5.egat.co.th/home/ผลิตภัณฑ์เบอร์5/` เพิ่มเติมในระยะถัดไป)
2. **AI Vision / Bill OCR แบบอัตโนมัติ:** ต้องใส่ `GEMINI_API_KEY` หรือ `OPENAI_API_KEY` ใน `.env` เพื่อวิเคราะห์ภาพถ่ายฉลากและอ่านตัวเลขจากบิลด้วยโมเดล Vision จริง (หากยังไม่ใส่ ระบบจะให้ผู้ใช้เลือกยืนยันประเภท/ตัวเลขด้วยตนเองอย่างซื่อสัตย์)
3. **การยืนยันระยะเวลาการใช้ไฟของ Action Quest:** ภารกิจลดเวลาเปิดเครื่องใช้ไฟฟ้าอาศัยการรายงานของผู้ใช้ (`SELF_REPORTED`) จึงจัดเก็บไว้ในกลุ่ม `Estimated Impact` แยกจาก `Meter/Bill Impact`
4. **Auth สำหรับ Production:** เวอร์ชัน Hackathon ใช้ Token Session แบบอุปกรณ์/บัญชีท้องถิ่น (`X-EcoQuest-Token`) เพื่อความรวดเร็วในการทดสอบโดยไม่ต้องบังคับลงทะเบียนด้วยอีเมลหรือข้อมูลส่วนตัว
