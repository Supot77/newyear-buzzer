# Design Specification: Flexible Game Show Buzzer (Phased Rollout)

- **Date:** 2026-12-13
- **Project:** `d:\NewYear\new year` (Next.js 15 App Router + Supabase Postgres RPC + Supabase Realtime)
- **Status:** Ready for User Approval (Builder Check, Critic Audit & Passerby UX Audit incorporated)

---

## 1. Intent & Why

โปรเจกต์เดิม (**New Year Buzzer**) ถูกสร้างมาเพื่อเกมตอบคำถามรูปแบบเดียวคือแบ่งทีมตาม "ชั้นปี" (`years`), กดติดคนแรกแล้วล็อกจอทันที (`LOCKED_WINNER`), ตอบถูกได้ `+1` คะแนนคงที่ และข้อความบนจอผูกตายตัวกับ "งานปีใหม่สาขา"

เป้าหมายของการอัปเกรดครั้งนี้คือเปลี่ยนเว็บให้เป็น **ระบบ Buzzer กลางสำหรับเกมโชว์** ที่แยกออกจากเนื้อหาเกมอย่างสมบูรณ์ (เนื้อหาเกมใช้สไลด์แยกหรือพิธีกรคิดสดหน้างาน เช่น เกมทายเพลงแปลภาษาที่จะทำสไลด์ภายหลัง) เพื่อให้ทีมจัดงานสลับกติกาและโหมดเกมไปมาได้ทันทีโดยไม่ต้องแก้โค้ด ไม่ต้องให้ผู้เล่นสแกนเข้าห้องใหม่ และคนธรรมดาที่ไม่เคยใช้ระบบมาก่อนสามารถเข้าใจและเล่นได้ภายใน 5 วินาที

เนื่องจากรูปแบบเกมทั้งหมดยังไม่สรุป (รอประชุมทีม) งานนี้จึงแบ่งเป็น **2 เฟส**:
- **เฟส 1 (ขอบเขตที่ออกแบบและจะลงมือสร้างทันที)**: โครงสร้าง Buzzer อเนกประสงค์ที่นิ่ง ปลอดภัย กันพลาดหน้างาน และใช้งานง่ายสำหรับคนใหม่ เพื่อนำไปทดลองกดจริงประกอบการประชุมทีม
- **เฟส 2 (ทำหลังประชุมสรุปเกมและสถานที่จริง)**: ตัวจับเวลา (Timer), เสียงเอฟเฟกต์ Web Audio API / Soundboard, โหมดจอกลางคู่สไลด์ (`Compact` / `Chroma Overlay`), และปิดท้ายด้วยสไลด์เกมทายเพลงแปลภาษา

---

## 2. Goals, Non-Goals & Anti-Goals

### Phase 1 Goals (สร้างทันทีในรอบนี้)
1. **สลับโหมดทีม/เดี่ยวกลางงานได้ไร้รอยต่อ**: ผู้เล่นเลือกกลุ่มครั้งเดียวตอนเข้าห้อง จากนั้นแอดมินสลับ `TEAM` และ `SOLO` กลางงานได้ทันทีโดยผู้เล่นไม่ต้องรีจอยและไม่มีหน้าต่างเลือกทีมเด้งขัดจังหวะ
2. **กติกาการกดและคิว 2 รูปแบบ**:
   - `CLASSIC_LOCK`: กดคนแรกแล้วล็อกจอทันที (`LOCKED_WINNER`) พร้อมเก็บคิวสำรอง
   - `SPEED_QUEUE`: ไม่ล็อกจอ เปิดให้แข่งกดความเร็ว โชว์อันดับ Top 15 พร้อมเวลาห่างระดับมิลลิวินาที (`+0.14 วิ`) และแจกแต้มได้หลายคนในข้อเดียว
3. **กฎตอบผิดและคะแนนยืดหยุ่น**: เลือกตัดสิทธิ์ทั้งกลุ่ม ตัดสิทธิ์เฉพาะคนกด หรือไม่ตัดสิทธิ์ได้ ปรับแต้มต่อข้อ (`+1/+2/+3/+5/กำหนดเอง`), สวิตช์ **โบนัส `x2`**, หักแต้มเมื่อตอบผิด (`wrongPenalty`), ซ่อนคะแนนบนจอกลาง (`hideScores`), และโยนแต้มเดี่ยวเข้าคะแนนกลุ่มได้ (`soloCreditTeam`)
4. **Preset 1 คลิก + ปรับสด**: สลับชุดกติกาหลักในคลิกเดียวบน `/admin` และปรับรายตัวทับได้
5. **กันพลาดหน้างานระดับรายการจริง**:
   - แยก `/admin` เป็น 2 แท็บชัดเจน (`คุมเวทีสด / Live Deck` vs `ตั้งค่าและห้อง / Setup`)
   - ปุ่ม **Undo 1 ขั้น** ย้อนคำตัดสิน ถูก/ผิด/ล้างรอบ ล่าสุดได้แม่นยำ (รวมคะแนนที่ถูกบวก/หัก)
   - ป้องกัน Supabase Realtime ล่มด้วย **Top 15 Broadcast Cap** (ทุกคนยังได้ `#rank` และ `+deltaMs` ของตัวเอง)
   - ปุ่มล็อกห้องไม่รับผู้เล่นใหม่ (`joinLocked`) พร้อมโหมด "ดูคะแนนสด" สำหรับคนมาช้า
   - **Screen Wake Lock** บนจอมือถือผู้เล่นเพื่อไม่ให้จอดับขณะรอคำถาม
   - **ระบบกันกดรัวสแปมหน้าจอ (Anti-Spam 3 วิ)**: ตรวจจับการกดปุ่มรัวๆ ระหว่างรอรอบ (แตะ `>= 3` ครั้งใน `1.5 วิ`) ล็อกปุ่มผู้เล่นคนนั้นชั่วคราว **3 วินาที** พร้อมนับถอยหลังบนจอ (คงค้างข้ามการรีเฟรชแท็บ และมีเกราะฝั่งเซิร์ฟเวอร์กันยิง `/api/buzz` รัวด้วย)
   - คีย์ลัดควบคุมรอบบนแท็บ `Live Deck` พร้อมกันกดเบิ้ล `Space` และกันชนช่องพิมพ์
6. **UX สำหรับคนเดินผ่านมาครั้งแรก (5-Second Onboarding)**:
   - ตรึงตำแหน่งปุ่ม Buzzer ไว้จุดเดิมทั้งตอน `LOCKED` (ปุ่มเทาปิดล็อก) และ `OPEN` (ปุ่มแดงสดพร้อมกด)
   - แถบสถานะกติกาภาษาคนบนทั้ง `/` และ `/display` พร้อมป้ายแจ้งเตือนเบาๆ เมื่อสลับโหมดทีม/เดี่ยว
   - เก็บทางเข้า `/admin` ออกจากแถบหน้าเล่นจริงของมือถือ (เหลือลิงก์เล็กท้ายหน้าเข้าห้องเท่านั้น) และเปลี่ยนไอคอนเปลี่ยนชื่อ/ทีมให้มีคำอธิบายชัด
   - Feedback โปร่งใสเมื่อกดช้ากว่าคนอื่น (แสดงอันดับและเวลาห่างจริง) และไฮไลต์อันดับ 1 บน `/display`
   - ภาษาบน `/admin` เป็นภาษาคนจัดงานทั้งหมด พร้อมไฮไลต์ปุ่มขั้นถัดไปที่ควรกด

### Phase 2 Roadmap (เก็บไว้หลังประชุม — ไม่รวมในแผนลงมือทำรอบนี้)
- ตัวจับเวลานับถอยหลัง (Timer) พร้อมกติกาหมดเวลา (Advisory vs Auto-cutoff)
- ระบบเสียงเอฟเฟกต์ Web Audio API บน `/display` (พร้อมทางเลือกออกเสียงที่ `/admin`) และ Soundboard
- โหมดจอกลาง `Compact` และ `Chroma Overlay` (OBS)
- สไลด์เกมทายเพลงจากเนื้อเพลงแปลภาษา (ไทยเป็นอังกฤษ / ต่างประเทศเป็นไทย)

### Non-Goals
- ไม่สร้างระบบฉายสไลด์ คลังเพลง หรือหน้าใส่คำถาม/เฉลยภายในเว็บ Buzzer
- ไม่รองรับหลายห้องพร้อมกัน (Multi-room tenancy) — คงห้องเดียว (`room:main`)
- ไม่สร้างระบบ CRUD บันทึก Custom Preset ใหม่ลงฐานข้อมูล — ใช้ Built-in Presets + แก้สดใน `game_state`
- ไม่รองรับคะแนนติดลบ — คะแนนต่ำสุดของทั้งกลุ่มและผู้เล่นอยู่ที่ `0`

### Anti-Goals (เงื่อนไขที่ถือว่าล้มเหลวแม้โค้ดจะรันผ่าน)
- **Race condition ตอนกดพร้อมกัน**: ต้องคุมลำดับการกดแบบ atomic ใน Postgres RPC (`FOR UPDATE`) เท่านั้น
- **Supabase Realtime ล่มตอนคนกดพร้อมกันใน `SPEED_QUEUE`/`SOLO`**: ต้องไม่ broadcast state เต็มก้อนเกิน Top 15 คิวต่อรอบ และต้องไม่ยัดรายชื่อผู้เล่น 200 คนลงใน payload
- **ผู้เล่นสับสนหรือหลงหน้า**: ต้องไม่มีปุ่ม `/admin` เด่นบนหน้ากดปุ่มของผู้เล่น และต้องไม่บังคับผู้เล่นรีจอยเมื่อแอดมินสลับโหมดกลางงาน
- **คีย์ลัดพังจังหวะเวที**: กด `Space` ขณะรอบกำลัง `OPEN` หรือ `LOCKED_WINNER` หรือขณะพิมพ์ใน `<input>` ต้องไม่เผลอล้างคิวที่คนเพิ่งกดเข้ามา
- **ข้อมูล UUID รั่วใน Public State**: Public JSON state ต้องไม่เปิดเผย raw `players.id` (คงใช้ `playerTag = sha256(player.id)`)

---

## 3. Constraints

- **Tech Stack เดิม**: Next.js 15 App Router, React 19, Tailwind CSS v4, TypeScript, Supabase Postgres + Realtime Broadcast (`room:main` / event `state_sync`), Vitest, Deploy บน Vercel
- **Additive SQL Migration**: เพิ่ม `supabase/migrations/004_flexible_buzzer.sql` ต่อจาก `001`–`003` โดยไม่ลบตารางเดิม (`years`, `players`, `game_state`, `buzz_queue`, `round_presses`, `admins`) และคง RLS สำหรับ `service_role` เท่านั้น
- **Admin & Player Security เดิม**: คง cookie session ของแอดมิน (`requireAdmin`) และ HMAC `playerToken` ของผู้เล่น (`verifyPlayerToken`)
- **Monotonic Sync Ordering**: ใช้ `state_version BIGINT` ใน `game_state` แทนการเทียบ `roundId`/`attemptNo` อย่างเดียว เพื่อแก้บั๊กที่ `isNewerOrEqualState` ปฏิเสธ state หลังกด `reset_counter` (รีรอบจาก `N` เป็น `1`) และเพื่อให้การแก้การตั้งค่า/คะแนน/Undo ซิงก์ทุกจอได้ทันที

---

## 4. Approaches Considered

| Approach | Summary | Tradeoffs | Decision |
| :--- | :--- | :--- | :--- |
| **A. Additive Schema + Postgres RPC Extension (Phased)** | เพิ่มคอลัมน์ผ่าน `004_flexible_buzzer.sql` บนห้องเดียว `room:main` คุมกติกา/Undo/Top-15 cap ใน Postgres RPC และแบ่งทำเฟส 1 ก่อนประชุม | หลังบ้านยังใช้ชื่อตาราง `years` และเป็นห้องเดียว แต่ atomic ปราศจาก race condition บน Vercel, กัน Realtime ล่ม, ต่อยอด auth/tests เดิมได้ทันที | **Picked** |
| **B. Clean Multi-Room Schema Rewrite** | สร้างตารางใหม่หมด (`rooms`, `teams`, `participants`, `presets`) รองรับหลายห้อง | โครง DB สะอาดและรองรับหลายห้อง แต่ต้องรื้อ API, Auth, Realtime และ tests ทั้งหมด เกินความจำเป็นสำหรับเวทีเดียว | Rejected |
| **C. Minimal SQL + Next.js/Client Rule Logic** | ให้ SQL แค่เก็บแถวการกด แล้วคำนวณกติกา/คะแนน/Undo ใน Next.js API และ Client | เขียน SQL น้อย แต่เกิด race condition บน Serverless และสถานะหลุดเมื่อรีเฟรชหรือเปิด `/admin` 2 เครื่อง | Rejected |

**เหตุผลที่เลือก Approach A**: สอดคล้องกับโครงสร้าง Vercel Serverless + Supabase ที่ผ่าน load-test แล้ว รักษาความแม่นยำระดับมิลลิวินาที และรองรับการแบ่งเฟสเพื่อนำไปเดโมในที่ประชุมได้เร็วที่สุด

---

## 5. Detailed Design (Phase 1)

### 5.1 Author Calls (จุดที่กำหนดค่าเริ่มต้นให้หลัง Builder Check & Critic Audit)

เพื่อให้แผนชัดเจนและพร้อมลงมือสร้างโดยไม่มีจุดคลุมเครือ จุดต่อไปนี้ถูกตัดสินใจกำหนดไว้ในสเปกนี้ (ผู้ใช้สามารถสั่งแก้ก่อนอนุมัติได้):
1. **Top 15 Broadcast Cap**: `PublicGameState.queue` และ `soloLeaderboard` จำกัดสูงสุด **15 อันดับ** และ `/api/buzz` จะ broadcast Realtime เฉพาะเมื่อ `isWinner || rank <= 15` เพื่อปกป้องโควตา Supabase Free tier (`100 msg/s`) ขณะที่ผู้เล่นทุกคน (แม้กดได้อันดับ 16–200) ยังได้รับ `rank` และ `deltaMs` จริงของตัวเองใน HTTP response ของ `/api/buzz` ทันที และ `/admin` แท็บ Setup ยังเห็นรายชื่อ+คะแนนครบทุกคนผ่าน `GET /api/admin/players`
2. **เลือกกลุ่มครั้งเดียวตอนเข้าห้อง (`players.year_id` คง `NOT NULL`)**: ผู้เล่นเลือกกลุ่ม/ทีมครั้งเดียวตอนเข้าห้องเสมอ เมื่อแอดมินสลับไปโหมด `SOLO` ระบบแค่ปลดล็อกให้ทุกคนกดอิสระและนับคะแนนรายคน ทำให้ไม่มีปัญหาผู้เล่นโดนเด้งหน้าเลือกทีมขัดจังหวะกลางเกม
3. **การแยกสถานะ `SPEED_QUEUE` หลังปิดรับกด (`queue_visible`)**: เพิ่ม `queue_visible BOOLEAN` ใน `game_state` เพื่อให้ `admin_lock_round()` ปิดรับการกดแต่ยังโชว์อันดับ 1–15 บน `/display` และ `/` ได้ ขณะที่ `admin_reset_round()` หรือปิดข้อจะตั้ง `queue_visible = FALSE` เพื่อกลับสู่หน้าจอรอข้อถัดไป
4. **การแจกแต้มใน `SPEED_QUEUE`**: การกด `+N แต้ม` ที่แถวผู้เล่นในโหมด `SPEED_QUEUE` ใช้ค่าเริ่มต้น `closeRound: false` (แจกแต้มได้หลายคนในข้อเดียว เช่น อันดับ 1, 2, 3) พร้อมบล็อกไม่ให้แจกซ้ำแถวเดิม (`awarded = TRUE`) และมีปุ่ม "จบข้อ / ล้างจอ" แยกชัด หากแอดมินกด "เลือกตอบ" (`select_queue`) แล้วกด "ผิด" ระบบจะทำเครื่องหมายแถวนั้นว่า `consumed = TRUE` และพากลับมาที่ตารางอันดับ `SPEED_QUEUE` (ไม่บังคับเลื่อนคิวเอง)
5. **การทำงานของโบนัส `x2` (`bonus_multiplier`)**: ทำเป็นสวิตช์เปิด/ปิดโบนัสคูณสอง (`1` หรือ `2`) ที่โชว์ป้าย `โบนัส x2` เด่นทั้งบน `/display` และ `/` โดยคูณเฉพาะแต้มเมื่อตอบถูก (`roundPoints * bonusMultiplier`) ไม่คูณโทษตอบผิด (`wrongPenalty`) และ **รีเซ็ตกลับเป็น `1` อัตโนมัติ** เมื่อจบข้อ (ตอบถูกแบบปิดข้อ หรือกดล้างรอบ) เพื่อกันแอดมินลืมปิด
6. **การเปลี่ยนกติกากลางรอบ**: ปรับ `roundPoints`, `bonusMultiplier`, `wrongPenalty`, `hideScores`, `eventTitle`, `segmentTitle`, `groupLabel`, `joinLocked`, `antiSpamEnabled` ได้สดกลางรอบทันที ส่วนการเปลี่ยนโครงสร้างหลัก (`playMode`, `buzzMode`, `wrongAction` หรือกด Preset) ขณะรอบกำลังเปิด/มีคิวค้าง ระบบจะล็อกและรีเซ็ตรอบปัจจุบันให้อัตโนมัติ (หน้า `/admin` ขึ้นยืนยันสั้นๆ ก่อนรีเซ็ตหากรอบกำลังทำงานอยู่)
7. **ปุ่ม `Space` ปลอดภัย**: คีย์ลัด `Space` ใช้เปิดรอบใหม่เฉพาะเมื่อ `status === 'LOCKED'` (และมี cooldown 1.5 วินาทีหลังเปิดรอบ) เพื่อกันกดเบิ้ลล้างคิว
8. **เกณฑ์กันกดรัวสแปม 3 วิ (`antiSpamEnabled`)**: แตะปุ่มล็อกเพียง 1–2 ครั้งไม่ลงโทษ (กันพลาดเผลอแตะมือลั่น) แต่ถ้าแตะรัว **`>= 3` ครั้งภายใน `1.5 วินาที`** ขณะปุ่มยังไม่เปิด จะล็อกปุ่มคนนั้น **3 วินาที** ทันที (แม้พิธีกรจะเปิดรอบระหว่างนั้นก็ต้องรอครบ 3 วิ) และเปิดเป็นค่าเริ่มต้น (`antiSpamEnabled: true`) โดยปิดได้ในแท็บ `Setup`

---

### 5.2 Database Migration (`supabase/migrations/004_flexible_buzzer.sql`)

#### ตาราง `players`
- เพิ่ม `score INT NOT NULL DEFAULT 0 CHECK (score >= 0)`
- เพิ่ม `early_tap_count INT NOT NULL DEFAULT 0`, `last_early_tap_at TIMESTAMPTZ NULL`, `spam_locked_until TIMESTAMPTZ NULL` (สำหรับเกราะกันยิง `/api/buzz` สแปมฝั่งเซิร์ฟเวอร์)
- คง `year_id TEXT NOT NULL REFERENCES years(id) ON DELETE CASCADE`

#### ตาราง `buzz_queue`
- ลบ constraint `UNIQUE (round_id, attempt_no, year_id)` เดิม
- เพิ่ม `UNIQUE (round_id, attempt_no, player_id)`
- เพิ่ม `consumed BOOLEAN NOT NULL DEFAULT FALSE`
- เพิ่ม `awarded BOOLEAN NOT NULL DEFAULT FALSE`
- บันทึกเวลา `pressed_at` ด้วย `clock_timestamp()` เพื่อเก็บเวลาห่างระดับมิลลิวินาทีจริง (โดยยังใช้ลำดับ `id` ภายใต้ `FOR UPDATE` เป็นลำดับหลัก)

#### ตาราง `game_state`
เพิ่มคอลัมน์ต่อไปนี้บนแถว `id = 1`:
- `state_version BIGINT NOT NULL DEFAULT 1`
- `play_mode TEXT NOT NULL DEFAULT 'TEAM' CHECK (play_mode IN ('TEAM', 'SOLO'))`
- `buzz_mode TEXT NOT NULL DEFAULT 'CLASSIC_LOCK' CHECK (buzz_mode IN ('CLASSIC_LOCK', 'SPEED_QUEUE'))`
- `wrong_action TEXT NOT NULL DEFAULT 'ELIMINATE_GROUP' CHECK (wrong_action IN ('ELIMINATE_GROUP', 'ELIMINATE_PLAYER', 'NONE'))`
- `round_points INT NOT NULL DEFAULT 1 CHECK (round_points >= 0)`
- `bonus_multiplier INT NOT NULL DEFAULT 1 CHECK (bonus_multiplier IN (1, 2))`
- `wrong_penalty INT NOT NULL DEFAULT 0 CHECK (wrong_penalty >= 0)`
- `solo_credit_team BOOLEAN NOT NULL DEFAULT FALSE`
- `event_title TEXT NOT NULL DEFAULT 'Game Show Buzzer'`
- `segment_title TEXT NOT NULL DEFAULT ''`
- `group_label TEXT NOT NULL DEFAULT 'ทีม'`
- `hide_scores BOOLEAN NOT NULL DEFAULT FALSE`
- `join_locked BOOLEAN NOT NULL DEFAULT FALSE`
- `anti_spam_enabled BOOLEAN NOT NULL DEFAULT TRUE`
- `queue_visible BOOLEAN NOT NULL DEFAULT FALSE`
- `eliminated_player_ids UUID[] NOT NULL DEFAULT '{}'`
- `undo_snapshot JSONB NULL`

#### Helper Function
- `bump_game_state_version()`: อัปเดต `state_version = state_version + 1, updated_at = now()` บน `game_state WHERE id = 1` เรียกใช้ในทุก RPC และ API route ที่เปลี่ยนข้อมูลซึ่งสะท้อนใน `get_public_state()` (รวมถึงการเพิ่ม/แก้/ลบกลุ่ม, แก้คะแนน, ลบผู้เล่น)

---

### 5.3 Public State Contract (`PublicGameState`)

`get_public_state()` คืน JSONB ที่มีฟิลด์เดิมครบถ้วนและเพิ่มฟิลด์ใหม่:

```ts
export type PlayMode = "TEAM" | "SOLO";
export type BuzzMode = "CLASSIC_LOCK" | "SPEED_QUEUE";
export type WrongAction = "ELIMINATE_GROUP" | "ELIMINATE_PLAYER" | "NONE";

export interface GameConfig {
  playMode: PlayMode;
  buzzMode: BuzzMode;
  wrongAction: WrongAction;
  roundPoints: number;
  bonusMultiplier: 1 | 2;
  wrongPenalty: number;
  soloCreditTeam: boolean;
  eventTitle: string;
  segmentTitle: string;
  groupLabel: string;
  hideScores: boolean;
  joinLocked: boolean;
  antiSpamEnabled: boolean;
}

export interface QueueEntry {
  id: number;
  rank: number;
  yearId: string;
  yearLabel: string;
  yearColorHex: string;
  playerTag: string;      // sha256(player.id)
  nickname: string;
  pressedAt: string;
  deltaMs: number;        // ห่างจากอันดับ 1 (ms), อันดับ 1 = 0
  consumed: boolean;
  awarded: boolean;
}

export interface SoloScoreEntry {
  playerTag: string;
  nickname: string;
  yearId: string;
  yearLabel: string;
  yearColorHex: string;
  score: number;
}
```

ฟิลด์ระดับบนใน `PublicGameState`:
- คงเดิม: `roundId`, `attemptNo`, `status`, `activeYearId`, `activeYearLabel`, `activePlayerTag`, `activePlayerName`, `eliminatedYearIds`, `years`, `queue`, `updatedAt`
- เพิ่มใหม่:
  - `stateVersion: number`
  - `queueVisible: boolean`
  - `queueTotalCount: number` (จำนวนคนกดทั้งหมดในรอบนี้ แม้ `queue` จะส่งแค่ Top 15)
  - `canUndo: boolean` (`undo_snapshot IS NOT NULL` — ไม่ส่งไส้ใน snapshot ออก public)
  - `config: GameConfig`
  - `eliminatedPlayerTags: string[]` (SHA-256 ของ `eliminated_player_ids`)
  - `soloLeaderboard: SoloScoreEntry[]` (Top 15 เรียงตาม `score DESC, created_at ASC`)
  - `soloActiveScores: Record<string, number>` (map `playerTag -> score` เฉพาะผู้เล่นที่ `score > 0` เพื่อให้ผู้เล่นทุกคนเช็คคะแนนตัวเองได้ทันทีโดย payload ไม่บวมและไม่ต้องยิง API ซ้ำ; คนที่ไม่อยู่ใน map คือคะแนน `0`)

---

### 5.4 Core RPC Semantics

1. **`join_player(p_nickname, p_year_id, p_existing_player_id DEFAULT NULL)`**
   - ตรวจ `game_state.join_locked`: ถ้าเป็น `TRUE` และ `p_existing_player_id IS NULL` คืน `{ ok: false, code: 'JOIN_LOCKED' }`
   - ถ้า `p_existing_player_id` มีอยู่จริงใน `players`:
     - ถ้าย้ายไปกลุ่มใหม่ ต้องตรวจโควตา `max_players` ของกลุ่มปลายทางก่อน
     - ใช้ `UPDATE players SET nickname = v_clean_name, year_id = p_year_id WHERE id = v_player.id` เพื่อ **รักษา `id` และ `players.score` เดิมไว้**
   - ถ้าเป็นผู้เล่นใหม่: ตรวจโควตาแล้ว `INSERT` ตามเดิม
   - เรียก `bump_game_state_version()`

2. **`submit_buzz(p_player_id, p_round_id, p_attempt_no)`**
   - ตรวจ `players.spam_locked_until`: หาก `anti_spam_enabled = TRUE` และ `v_player.spam_locked_until > now()` คืน `{ ok: false, code: 'SPAM_COOLDOWN', cooldownMs }` ทันทีโดยไม่รบกวนคิว
   - ล็อก `game_state` ด้วย `FOR UPDATE`
   - ตรวจ `round_id` และ `attempt_no` (`STALE_ROUND`)
   - ตรวจสถานะรับกด:
     - `CLASSIC_LOCK`: รับเมื่อ `status = 'OPEN'` หรือ `status = 'LOCKED_WINNER'` ภายในหน้าต่างคิวสำรอง 3 วินาที
     - `SPEED_QUEUE`: รับเฉพาะเมื่อ `status = 'OPEN'`
     - หากถูกปฏิเสธเพราะ `ROUND_LOCKED` และ `anti_spam_enabled = TRUE`: นับ `early_tap_count` บนแถว `players` (รีเซ็ตถ้าห่างจาก `last_early_tap_at > 1.5s`); ถ้าครบ `>= 3` ครั้ง ให้ตั้ง `spam_locked_until = now() + interval '3 seconds'` และคืน `{ ok: false, code: 'SPAM_COOLDOWN', cooldownMs: 3000 }`
   - ตรวจการถูกตัดสิทธิ์:
     - ถ้า `p_player_id = ANY(eliminated_player_ids)` คืน `PLAYER_ELIMINATED`
     - ถ้า `play_mode = 'TEAM'` และ `v_player.year_id = ANY(eliminated_year_ids)` คืน `YEAR_ELIMINATED`
   - บันทึก `round_presses` (`ALREADY_PRESSED` ถ้าซ้ำ)
   - การลงคิว `buzz_queue`:
     - ถ้า `play_mode = 'TEAM'` และ `wrong_action = 'ELIMINATE_GROUP'`: ตรวจว่ามีแถวของ `year_id` เดียวกันใน `(round_id, attempt_no)` แล้วหรือยัง ถ้ามีแล้วไม่ insert ซ้ำ (แต่คำนวณ `deltaMs` จากอันดับ 1 เพื่อส่งกลับให้ผู้เล่นรู้ได้ว่ากดส่งถึงแล้ว)
     - กรณีอื่น: `INSERT INTO buzz_queue (..., pressed_at) VALUES (..., clock_timestamp())`
   - คำนวณ `v_rank` (ลำดับใน `(round_id, attempt_no)` ตาม `id ASC`) และ `v_delta_ms` (มิลลิวินาทีห่างจากคิวอันดับ 1)
   - การเปลี่ยนสถานะ:
     - `CLASSIC_LOCK` และ `status = 'OPEN'`: ตั้ง `status = 'LOCKED_WINNER'`, `active_player_id`, `active_year_id`, `locked_at = now()`, `queue_visible = TRUE`, `undo_snapshot = NULL`
     - `SPEED_QUEUE`: คง `status = 'OPEN'`, `queue_visible = TRUE`
   - `v_should_broadcast := v_is_winner OR (v_inserted_id IS NOT NULL AND v_rank <= 15)`
   - ถ้า `v_should_broadcast = TRUE` ให้เพิ่ม `state_version + 1`
   - คืน `{ ok: true, isWinner, queued, rank: v_rank, deltaMs: v_delta_ms, shouldBroadcast: v_should_broadcast }`
   - ใน `/api/buzz`: เรียก `broadcast()` เฉพาะเมื่อ `data.ok && data.shouldBroadcast`; กรณี `shouldBroadcast === false` เรียก `fetchState()` คืนให้ผู้เล่นคนนั้นพร้อม `rank` และ `deltaMs` โดยไม่ยิง Realtime เข้าห้อง

3. **`admin_open_round(p_keep_eliminated BOOLEAN DEFAULT FALSE)`**
   - `p_keep_eliminated = FALSE`: `round_id + 1`, `attempt_no = 1`, ล้าง `eliminated_*`
   - `p_keep_eliminated = TRUE`: `attempt_no + 1`, คง `eliminated_*`
   - ตั้ง `status = 'OPEN'`, `queue_visible = TRUE`, ล้าง `active_*`, `locked_at = NULL`, `undo_snapshot = NULL`, เพิ่ม `state_version`

4. **`admin_lock_round()`** (ปิดรับกดแต่คงตารางอันดับ `SPEED_QUEUE`)
   - ตั้ง `status = 'LOCKED'`, `queue_visible = TRUE`, `locked_at = NULL`, เพิ่ม `state_version` (ไม่ล้าง `buzz_queue` และไม่ล้าง `eliminated_*`)

5. **`admin_select_queue_entry(p_queue_id BIGINT)`**
   - ค้นหาแถว `buzz_queue` ใน `(round_id, attempt_no)` ปัจจุบัน
   - ตั้ง `status = 'LOCKED_WINNER'`, `active_player_id`, `active_year_id`, `queue_visible = TRUE`, เพิ่ม `state_version`

6. **`admin_mark_correct(p_points INT DEFAULT NULL, p_queue_id BIGINT DEFAULT NULL, p_close_round BOOLEAN DEFAULT TRUE)`**
   - แต้มที่ได้: `v_pts := COALESCE(p_points, v_gs.round_points * v_gs.bonus_multiplier)`
   - หาเป้าหมายจาก `p_queue_id` (ถ้าส่งมา) หรือจาก `active_player_id` / `active_year_id`
   - ถ้าเป้าหมายมาจาก `p_queue_id` และแถวนั้นมี `awarded = TRUE` ให้คืน `{ ok: false, code: 'ALREADY_AWARDED' }`
   - บันทึก `undo_snapshot` (รวม `prevYearScore` และ `prevPlayerScore` ก่อนบวก + สถานะแถวคิวเดิม + ฟิลด์ `game_state` เดิม)
   - บวกคะแนน (`TEAM`: บวก `years.score`, `SOLO`: บวก `players.score` และบวก `years.score` ด้วยถ้า `solo_credit_team = TRUE`)
   - อัปเดตแถวคิวเป้าหมาย `awarded = TRUE, consumed = TRUE`
   - ถ้า `p_close_round = TRUE`: ตั้ง `status = 'LOCKED'`, `queue_visible = FALSE`, ล้าง `active_*`, `eliminated_*`, และรีเซ็ต `bonus_multiplier = 1`
   - ถ้า `p_close_round = FALSE` (ใช้แจกหลายอันดับใน `SPEED_QUEUE`): ถ้าเพิ่ง `select_queue` ให้เคลียร์ `active_*` กลับไปหน้าตารางอันดับ (`status = 'LOCKED'`, `queue_visible = TRUE`) เพื่อให้จิ้มแจกอันดับถัดไปต่อได้
   - เพิ่ม `state_version`

7. **`admin_mark_wrong(p_penalty INT DEFAULT NULL)`** (รองรับทั้ง action `wrong` และ alias เดิม `next_year`)
   - ต้องมี `active_player_id` หรือ `active_year_id` อยู่
   - บันทึก `undo_snapshot` (รวมคะแนนก่อนหัก, แถวคิวที่ถูกมาร์ก `consumed`, และฟิลด์ `game_state` เดิม)
   - หักคะแนน `v_pen := COALESCE(p_penalty, v_gs.wrong_penalty)` (ไม่คูณ `bonus_multiplier`, ต่ำสุด `0`)
   - มาร์กแถวคิวปัจจุบัน `consumed = TRUE`
   - อัปเดตการตัดสิทธิ์ตาม `wrong_action`:
     - `ELIMINATE_GROUP` (เมื่อ `play_mode = 'TEAM'`): เพิ่ม `active_year_id` เข้า `eliminated_year_ids` (ถ้า `play_mode = 'SOLO'` ใช้ `ELIMINATE_PLAYER`)
     - `ELIMINATE_PLAYER`: เพิ่ม `active_player_id` เข้า `eliminated_player_ids`
     - `NONE`: ไม่เพิ่มเข้าลิสต์ตัดสิทธิ์
   - การไปต่อ:
     - ถ้า `buzz_mode = 'SPEED_QUEUE'`: กลับไปหน้าตารางอันดับ (`status = 'LOCKED'`, `active_* = NULL`, `queue_visible = TRUE`) คืน `{ ok: true, hasNext: false }`
     - ถ้า `buzz_mode = 'CLASSIC_LOCK'`: หาคิวถัดไปใน `(round_id, attempt_no)` ที่ `consumed = FALSE` และไม่ถูกตัดสิทธิ์ (ตาม `eliminated_player_ids` และ `eliminated_year_ids` หาก `TEAM + ELIMINATE_GROUP`) เรียงตาม `id ASC`:
       - พบ: ตั้ง `status = 'LOCKED_WINNER'`, อัปเดต `active_*`, คืน `{ ok: true, hasNext: true }`
       - ไม่พบ: ตั้ง `status = 'LOCKED'`, ล้าง `active_*`, `queue_visible = FALSE`, คืน `{ ok: true, hasNext: false }`
   - เพิ่ม `state_version`

8. **`admin_reset_round()` และ `admin_reset_round_counter()`**
   - `admin_reset_round()`: บันทึก `undo_snapshot` (เฉพาะเมื่อมี active winner / eliminations / queue_visible), ตั้ง `status = 'LOCKED'`, `queue_visible = FALSE`, ล้าง `active_*`, `eliminated_*`, รีเซ็ต `bonus_multiplier = 1`, เพิ่ม `state_version`
   - `admin_reset_round_counter()`: ล้าง `buzz_queue`, `round_presses`, รี `round_id = 1, attempt_no = 1`, `status = 'LOCKED'`, `queue_visible = FALSE`, `bonus_multiplier = 1`, `undo_snapshot = NULL`, เพิ่ม `state_version`

9. **`admin_undo_last()`** (ใหม่ — Undo 1 ขั้นแบบ Atomic)
   - ล็อก `game_state` `FOR UPDATE`; ถ้า `undo_snapshot IS NULL` คืน `{ ok: false, code: 'NOTHING_TO_UNDO' }`
   - คืนค่า `years.score` และ/หรือ `players.score` กลับเป็น `prevYearScore` / `prevPlayerScore` เป๊ะๆ
   - คืนค่า `consumed` / `awarded` ของแถว `buzz_queue` ที่เกี่ยวข้อง
   - คืนค่า `status`, `active_year_id`, `active_player_id`, `eliminated_year_ids`, `eliminated_player_ids`, `queue_visible`, `bonus_multiplier`
   - ล้าง `undo_snapshot = NULL`, เพิ่ม `state_version`

10. **`admin_update_settings(p_patch JSONB)`** (ใหม่)
    - ตรวจว่ามีคีย์โครงสร้างเปลี่ยนหรือไม่ (`playMode`, `buzzMode`, `wrongAction`)
    - หากคีย์โครงสร้างเปลี่ยนและรอบกำลังทำงานอยู่ (`status <> 'LOCKED'` หรือ `queue_visible = TRUE` หรือมี `eliminated_*`): ทำการล็อกและรีเซ็ตรอบปัจจุบัน (`status = 'LOCKED'`, `active_* = NULL`, `eliminated_* = '{}'`, `queue_visible = FALSE`, `undo_snapshot = NULL`) อัตโนมัติใน transaction เดียวกัน
    - อัปเดตฟิลด์ config ทั้งหมดที่ส่งมาพร้อมตรวจขอบเขตค่า และเพิ่ม `state_version`

11. **`admin_update_player_score(p_player_id UUID, p_score_delta INT DEFAULT NULL, p_score INT DEFAULT NULL)`** (ใหม่)
    - ปรับ `players.score = GREATEST(0, ...)` และเรียก `bump_game_state_version()`

---

### 5.5 Built-in Game Presets (`src/lib/presets.ts`)

1. **`classic_team` — "ทีมแย่งตอบ (Classic)"**: `TEAM`, `CLASSIC_LOCK`, `ELIMINATE_GROUP`, `roundPoints: 1`, `wrongPenalty: 0`
2. **`steal_penalty` — "ทีมชิงไหวพริบ (หักแต้ม)"**: `TEAM`, `CLASSIC_LOCK`, `ELIMINATE_PLAYER`, `roundPoints: 2`, `wrongPenalty: 1`
3. **`solo_clash` — "เดี่ยวแย่งตอบ"**: `SOLO`, `CLASSIC_LOCK`, `ELIMINATE_PLAYER`, `roundPoints: 1`, `wrongPenalty: 0`, `soloCreditTeam: false`
4. **`speed_order` — "แข่งความเร็ว (Speed Order)"**: `TEAM`, `SPEED_QUEUE`, `NONE`, `roundPoints: 1`, `wrongPenalty: 0`

---

### 5.6 API Routes

- `POST /api/admin/round`: รองรับ `open`, `reopen_remaining`, `lock`, `select_queue`, `correct` (รับ `points`, `queueId`, `closeRound`), `wrong` (รับ `penalty`), `next_year` (alias ของ `wrong`), `reset`, `reset_counter`, `undo`
- `PATCH /api/admin/settings` (ใหม่): รับ `presetId` และ/หรือ config fields เพื่อเรียก `admin_update_settings` แล้ว broadcast
- `PATCH /api/admin/players`: ปรับคะแนนรายคน (`playerId`, `scoreDelta` / `score`)
- `DELETE /api/admin/players`: รองรับ `playerId` และ `scope = players | scores | team_scores | solo_scores` (ทุกกรณีเรียก `bump_game_state_version()`)
- `PATCH /api/admin/years`: เพิ่มรองรับ `colorHex` พร้อมเรียก `bump_game_state_version()` ใน `POST`/`PATCH`/`DELETE`
- `POST /api/buzz`: คืน `{ ok, isWinner, queued, rank, deltaMs, state }` และ broadcast เฉพาะเมื่อ `data.shouldBroadcast === true`

---

### 5.7 UI / UX Behavior Across the 3 Pages

#### 1. หน้าผู้เล่น (`/`) — ออกแบบให้คนเดินผ่านมาเล่นได้ใน 5 วินาที
- **หน้าลงชื่อเข้าห้อง (`JOIN`)**:
  - แสดง `config.eventTitle` + `config.segmentTitle` + ป้ายโหมดปัจจุบันแบบภาษาคน (เช่น `ตอนนี้เล่น: โหมดทีม • กดก่อนได้ตอบ`)
  - ใช้ `config.groupLabel` แทน "ชั้นปี" ทุกจุด
  - ถ้า `config.joinLocked === true` และยังไม่มี session ผู้เล่น: แสดงการ์ดภาษาคน "ปิดรับผู้เล่นใหม่ชั่วคราว" พร้อมปุ่ม **"ดูคะแนนสด"** (โหมดผู้ชม ไม่แสดง error ภาษาเทคนิค)
  - ลิงก์สำหรับทีมงาน (`/admin`, `/display`) วางเป็นตัวอักษรขนาดเล็กด้านล่างสุดของหน้าลงชื่อเท่านั้น
- **หน้าเล่นเกมหลัก**:
  - **ไม่มีปุ่ม `/admin` บนแถบหัวหน้าเล่นจริง** ป้องกันคนกดพลาดหลงหน้า; ปุ่มเปลี่ยนชื่อ/กลุ่มมีป้ายข้อความชัด (`เปลี่ยนชื่อ/ทีม`)
  - **Screen Wake Lock**: ขอ `navigator.wakeLock.request("screen")` เมื่ออยู่หน้าเล่นเกมและขอซ้ำเมื่อกลับมา `visibilityState === "visible"` (fallback เงียบๆ หากเบราว์เซอร์ไม่รองรับ)
  - **แถบสถานะกติกาภาษาคน**: แสดงตลอดด้านบนปุ่ม เช่น `โหมดทีม • +2 แต้ม (โบนัส x2) • ผิด -1` และขึ้นแถบแจ้งเตือนสั้นๆ (3–4 วิ) ทุกครั้งที่ `config.playMode` หรือ `config.buzzMode` เปลี่ยน
  - **ตรึงตำแหน่งปุ่ม Buzzer ตายตัว + กันกดรัว 3 วิ**:
    - `LOCKED` (รอพิธีกรเปิด): แสดงปุ่มยักษ์สีเทาปิดล็อกอยู่ในตำแหน่งเดียวกับปุ่มกดจริง พร้อมข้อความ "รอพิธีกรเปิดรอบ — วางนิ้วรอตรงนี้ได้เลย"
    - **Anti-Spam 3 วิ**: หาก `config.antiSpamEnabled === true` และผู้เล่นแตะรัวบนปุ่มล็อก **`>= 3` ครั้งภายใน `1.5 วิ`** ปุ่มจะขึ้นสถานะเตือนสีส้ม/แดงและล็อกคูลดาวน์ **3.0 วินาที** พร้อมนับถอยหลัง `"กดรัวเกินไป! รอ 2.4 วิ"` (เก็บ timestamp ลง `sessionStorage` กันรีเฟรชหนี และแม้วินาทีนั้นรอบจะ `OPEN` ก็ต้องรอจนครบ 3 วิ)
    - `OPEN`: เปลี่ยนปุ่มเดิมเป็นสีแดงสด "กดแย่งตอบ!" ทันทีโดยไม่ขยับตำแหน่ง (หากไม่ได้ติดคูลดาวน์สแปม)
    - `ACTIVE_SELF` / `ACTIVE_TEAMMATE` / `ELIMINATED_GROUP` / `ELIMINATED_PLAYER` / `LOCKED_OTHER`: สีและข้อความภาษาคนชัดเจน แยกกรณีถูกตัดสิทธิ์คนเดียวกับทั้งทีม
    - **Transparent Delay Feedback**: เมื่อผู้เล่นกดติดใน `SPEED_QUEUE` หรือกดช้ากว่าคนแรกใน `CLASSIC_LOCK` แสดงอันดับและเวลาห่างจริง (จาก `queue` หรือจาก response `/api/buzz` ที่เก็บไว้ใน state ของรอบนั้น) เช่น `คุณกดได้อันดับ #4 (ช้ากว่า 0.28 วิ)`
  - **แถบคะแนน**: โหมด `TEAM` (หรือ `SOLO + soloCreditTeam`) แสดง `ScoreBar` กลุ่ม; โหมด `SOLO` แสดงคะแนนตัวเอง (จาก `soloActiveScores[player.playerTag] ?? 0`) คู่กับอันดับ Top 3 เดี่ยว; เมื่อ `hideScores = true` แสดง `?` แทนเลขคะแนน

#### 2. หน้าผู้ดูแล (`/admin`) — แยก 2 แท็บ ภาษาคน กันกดพลาด
- **แท็บที่ 1: `คุมเวทีสด (Live Deck)`** (หน้าหลักที่เปิดค้างตอนรันงาน):
  - แถบหัวกะทัดรัด: ชื่อรายการ/ช่วงเกมปัจจุบัน, ป้ายโหมดปัจจุบัน, ปุ่มเปลี่ยนแต้มด่วน (`+1/+2/+3/+5`), สวิตช์ **โบนัส `x2`**, สวิตช์ **ซ่อนคะแนน**
  - **การ์ดคุมรอบ (ภาษาคน + ไฮไลต์ขั้นถัดไป)**:
    - แสดงปุ่มตามบริบทของโหมด (`CLASSIC_LOCK` vs `SPEED_QUEUE`) และเน้นกรอบ/สีที่ปุ่ม "ขั้นถัดไปที่ควรกด"
    - ปุ่ม **Undo ล่าสุด** แสดงชัดเจนเมื่อ `state.canUndo === true`
    - คีย์ลัดพร้อมป้ายบอกบนปุ่ม (ทำงานเฉพาะบนแท็บ `Live Deck` และไม่อยู่ในช่องพิมพ์):
      - `Space`: เปิดรอบใหม่ (กดได้เฉพาะเมื่อ `status === 'LOCKED'` + cooldown 1.5 วิ)
      - `C`: ตอบถูก (`+แต้ม`)
      - `X`: ตอบผิด / โยนคิวถัดไป
      - `R`: เปิดให้ฝ่ายที่เหลือแย่งกด
      - `Z`: Undo ล่าสุด
      - `Esc`: ล็อก/ปิดรับกด หรือ ข้ามข้อ
  - **รายการคิวรอบนี้**: แสดงเวลาห่าง `+0.00 วิ` (และจำนวนรวม `แสดง 15 จาก N คน`); ในโหมด `SPEED_QUEUE` มีปุ่มต่อแถว **"ให้ +N แต้ม"** (แจกได้หลายคน กดซ้ำไม่ได้) และ **"เลือกขึ้นจอ"** (`select_queue`) พร้อมปุ่ม **"จบข้อ / ล้างจอ"**
- **แท็บที่ 2: `ตั้งค่าและห้อง (Setup)`**:
  - ปุ่ม Preset 4 แบบ (คลิกเดียวสลับ — ถามยืนยันสั้นๆ หากกำลังมีรอบค้างอยู่)
  - ปรับกติการายตัว (`playMode`, `buzzMode`, `wrongAction`, `roundPoints`, `wrongPenalty`, `soloCreditTeam`, `eventTitle`, `segmentTitle`, `groupLabel`, `joinLocked`, `antiSpamEnabled`)
  - จัดการกลุ่ม (เพิ่ม, เปลี่ยนชื่อ, เปลี่ยนสี, โควตา, +/- คะแนน) + จัดการคะแนนเดี่ยว (ค้นหา/ปรับ +/- คะแนนรายคน) + ปุ่มรีเซ็ตแยก (`รีคะแนนกลุ่ม`, `รีคะแนนเดี่ยว`, `รีคะแนนทั้งหมด`, `ล้างรายชื่อผู้เล่น`, `รีเลขรอบเป็น 1`)
  - จัดการบัญชีแอดมิน (คงเดิม)

#### 3. หน้าจอกลาง (`/display`)
- แสดง `config.eventTitle`, ป้าย `config.segmentTitle` (ถ้ามี) และแถบสถานะกติกาภาษาคน (โหมด + แต้มรอบนี้ + ป้าย **โบนัส `x2`** เด่นชัดเมื่อเปิด + โทษตอบผิด)
- **Scoreboard**:
  - `TEAM`: แสดง `ScoreBar` ของทุกกลุ่ม พร้อมไฮไลต์มงกุฎ/กรอบทองให้กลุ่มนำอันดับ 1 (เมื่อคะแนนสูงสุด > 0)
  - `SOLO`: แสดงบอร์ด Top 5 รายคนพร้อมสีกลุ่ม (และแถบกลุ่มเล็กด้านข้างหากเปิด `soloCreditTeam`)
  - เมื่อ `hideScores = true`: แสดง `???` แทนตัวเลขและซ่อนอันดับผู้นำไว้ลุ้นตอนเฉลย
- **เวทีกลาง**:
  - `LOCKED` (`queueVisible = false`): รอคำถามจากพิธีกร
  - `OPEN` (`CLASSIC_LOCK`): เปิดให้กดแล้ว!
  - `LOCKED_WINNER`: ฝ่ายที่ได้สิทธิ์ตอบ + คิวสำรอง
  - `SPEED_QUEUE` (`OPEN` หรือ `LOCKED` ที่ `queueVisible = true`): แสดงตารางอันดับความเร็ว Top 10 บนจอใหญ่พร้อม `+0.00 วิ` และเครื่องหมายถูกบนแถวที่ได้รับคะแนนแล้ว (และข้อความรวมทั้งหมดหากมีผู้กดเกิน 10 คน)

---

## 6. What's Left to the Builder

ส่วนต่อไปนี้เปิดให้ผู้สร้างตัดสินใจรายละเอียดให้เหมาะกับสไตล์โค้ดเดิม:
- การแบ่งไฟล์ component และ hook ย่อยภายใต้ `src/components/` และ `src/hooks/` (เช่น `useWakeLock`, `useAdminHotkeys`, `SoloLeaderboard`, `RuleBadge`)
- การปรับ `isNewerOrEqualState` ใน `src/lib/realtime-order.ts` ให้ยึด `stateVersion` เป็นหลัก (พร้อม fallback สำหรับ unit tests/snapshot เดิม)
- รายละเอียดการจัดวาง layout, typography, contrast และ responsive breakpoint โดยยึด design tokens ใน `src/app/globals.css`
- รายละเอียด unit tests ใหม่ใน `src/__tests__/` (ครอบคลุม `derivePlayerViewMode`, `isNewerOrEqualState`, `handleBuzzRequest`, `handleAdminRoundAction`, presets, hotkey guard) และการอัปเดต `scripts/load-test.mjs` ให้เทสต์ทั้ง `CLASSIC_LOCK` และ `SPEED_QUEUE`
