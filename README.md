# Game Show Buzzer (Vercel + Supabase)

ระบบ Buzzer กลางสำหรับเกมโชว์และปาร์ตี้ แยกออกจากเนื้อหาเกม (ใช้สไลด์หรือพิธีกรคิดสดคู่กันได้) รองรับการสลับโหมดทีม/เดี่ยว ลำดับความเร็ว โบนัสแต้ม และกันกดรัวสแปมแบบเรียลไทม์

## 1. ตั้งค่า Supabase
1. สร้างโปรเจกต์ใหม่บน Supabase
2. เปิด **SQL Editor** แล้วรัน migration ตามลำดับ:
   - `supabase/migrations/001_init.sql`
   - `supabase/migrations/002_admin_auth.sql`
   - `supabase/migrations/003_reset_round_counter.sql`
   - `supabase/migrations/004_flexible_buzzer.sql` (สำหรับระบบ Buzzer ยืดหยุ่นเฟส 1)
3. คัดลอกค่า `Project URL`, `anon public key` และ `service_role key`

## 2. ตั้งค่า Local & ทดสอบ
1. คัดลอก `.env.example` เป็น `.env.local` แล้วกรอกค่าจาก Supabase พร้อมตั้ง `ADMIN_PIN` และ `ADMIN_SESSION_SECRET`
2. รัน `npm run dev`
3. เปิดหน้าเว็บ:
   - `/` หน้าจอผู้เล่น (กันกดรัว 3 วิ, Wake Lock, โหมดดูคะแนนสดเมื่อปิดรับผู้เล่น, แสดงอันดับ/เวลาห่าง)
   - `/admin` แผงควบคุม 2 แท็บ (`คุมเวทีสด` พร้อมคีย์ลัด `Space / C / X / R / Z / Esc` + Undo 1 ขั้น และ `ตั้งค่าและห้อง` พร้อม 4 Presets)
   - `/display` หน้าจอกลางโปรเจกเตอร์ (รองรับโหมดทีม, โหมดเดี่ยว, Speed Order Top 10, ป้ายโบนัส `x2` และซ่อนคะแนน)
4. รันทดสอบหน่วย ตรวจ TypeScript และจำลองผู้เล่นกดพร้อมกัน:
   - `npm test`
   - `npm run typecheck`
   - `node scripts/load-test.mjs` (ขณะรัน `npm run dev`)

## 3. Deploy บน Vercel
1. Push โฟลเดอร์นี้ขึ้น GitHub แล้ว Import เข้า Vercel
2. เพิ่ม Environment Variables ใน Vercel ให้ครบตาม `.env.example`
3. Deploy และเปิด `/display` บนจอโปรเจกเตอร์ให้ทุกคนสแกน QR Code เข้าร่วมได้ทันที
