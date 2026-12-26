# คาราโอเกะปีใหม่: คู่มือสำหรับ AI ที่ช่วยติดตั้งหรือแก้โค้ด

เว็บร้องคาราโอเกะกับเพื่อน ทีวีเล่นคลิปจาก YouTube เพื่อนสแกน QR เข้าห้องแล้วจองเพลง ดูคิว ดูเนื้อร้อง และเชียร์จากมือถือ
ถ้าผู้ใช้ส่งลิงก์ repo นี้มาให้ติดตั้ง ทำตามส่วน ก ถ้าให้แก้โค้ด อ่านส่วน ข ด้วย

# ส่วน ก: ติดตั้งให้ผู้ใช้

## ข้อตกลงระหว่างติดตั้ง

- **ห้ามขอให้ผู้ใช้วางคีย์หรือ token ในแชท** ให้เขาใส่ในไฟล์เอง แล้วบอกว่าใส่แล้ว
- **ห้ามเปิดอ่านหรือพิมพ์เนื้อหาของ `.env.local` และ `.env.tools.local`** รัน `npm run doctor` แทน คำสั่งนี้บอกแค่ว่ามีหรือยังขาด และบอกขั้นถัดไป
- **การสมัครบัญชี การล็อกอิน และการสร้าง token เป็นงานของผู้ใช้** บอกทางไปทีละหน้า แล้วรอ
- **ก่อนเขียนลงฐานข้อมูล** บอกชื่อโปรเจกต์ที่ `node scripts/db.mjs status` แสดง แล้วให้ผู้ใช้ยืนยันว่าใช่ ถ้ามีคำเตือนว่ามีตารางอื่นอยู่แล้ว ให้หยุดถามก่อน
- **ไลเซนส์** ใช้ แก้ และแจกต่อได้ฟรี แต่ห้ามขายหรือใช้หารายได้ (ดู [LICENSE](LICENSE)) ถ้าผู้ใช้บอกว่าจะเปิดเก็บเงินหรือใช้ในร้าน ให้บอกข้อนี้ก่อนติดตั้ง
- คุยกับผู้ใช้เป็นภาษาไทย ทีละขั้น อย่าส่งคำสั่งยาวๆ ทีเดียว

## ถามก่อนเริ่ม 1 คำถาม

> อยากลองดูในเครื่องก่อน (5 นาที ไม่ต้องสมัครอะไร) หรือติดตั้งไว้ใช้จริงให้เพื่อนเข้าจากมือถือได้เลย

ถ้าไม่แน่ใจ ทำแบบที่ 1 ก่อนเสมอ

## แบบที่ 1: ลองในเครื่อง

ต้องมี [Node.js](https://nodejs.org) รุ่น LTS (22.18 ขึ้นไป) และ [git](https://git-scm.com) ถ้าไม่มี git ให้กด **Code → Download ZIP** ในหน้า GitHub แล้วแตกไฟล์แทน

```
git clone https://github.com/kpcrmv4/karaoke-party karaoke
cd karaoke
npm install
npm run local
```

`npm run local` ต้องเปิดค้างไว้ มีฐานข้อมูลจำลองในเครื่องให้ ข้อมูลหายเมื่อปิด พาผู้ใช้ลองตามลำดับนี้

1. เปิด http://localhost:4800 แล้วย่อหน้าต่างให้แคบเท่ามือถือ หน้าเว็บจะเปลี่ยนเป็นแบบมือถือ กด **สร้างห้อง** ใส่ชื่อ จะได้รหัส 6 ตัว
2. เปิดหน้าต่างใหม่ที่อยู่เดียวกัน ขยายให้กว้าง หน้านี้คือทีวี ใส่รหัสในช่อง แล้วกด **เปิดจอทีวี** หน้านี้จะเต็มจอ กด Esc เพื่อกลับไปหน้าต่างแรก
3. ในหน้าต่างแคบ จองเพลง แล้วกด **เริ่มร้องเลย** บนหน้าทีวี ลองเชียร์ดู

ถ้าผู้ใช้อยากดูแบบใช้มือถือเครื่องเดียว หลังข้อ 1 ให้กด **ใช้มือถือนี้เป็นจอ** ในหน้าต่างแคบแทนข้อ 2

อย่าเริ่มจากกดสร้างห้องบนหน้ากว้าง เพราะต้องใช้มือถือสแกน QR ซึ่งมือถือเปิด localhost ของคอมไม่ได้ ถ้าจะให้เพื่อนเข้าจากมือถือ ใช้แบบที่ 2

## แบบที่ 2: ใช้จริง

ต้องมีบัญชี [GitHub](https://github.com), [Supabase](https://supabase.com) และ [Vercel](https://vercel.com) แพ็กเกจฟรีพอสำหรับงานเลี้ยง

1. **โหลดโค้ดและตรวจเครื่อง** ให้ผู้ใช้กด **Fork** ในหน้า GitHub ก่อน แล้ว clone จาก fork ของเขา จะได้ push การแก้ไขและให้ Vercel อัปเดตเองได้ จากนั้น `npm install` แล้วรัน `npm run doctor` มันบอกขั้นถัดไปจนพร้อมเปิดในเครื่อง รันซ้ำได้หลังทำแต่ละข้อ
2. **สร้างโปรเจกต์ Supabase** (ผู้ใช้ทำ) สร้างใหม่ อย่าใช้ร่วมกับโปรเจกต์อื่น เลือกภูมิภาค Singapore ให้อยู่ใกล้ Vercel ที่ตั้งไว้
3. **ใส่ค่า** คัดลอก `.env.example` เป็น `.env.local` ให้ผู้ใช้ใส่ 2 ค่าแรก ในไฟล์มีบอกว่าเอามาจากหน้าไหน
4. **ติดตั้งฐานข้อมูล** เลือกทางเดียว
   - **ให้สคริปต์ทำ:** คัดลอก `.env.tools.example` เป็น `.env.tools.local` ให้ผู้ใช้ใส่ access token แล้วรัน

     ```
     node scripts/db.mjs status
     node scripts/db.mjs apply --project=<ref ที่ status แสดง>
     node scripts/db.mjs guests --project=<ref เดียวกัน>
     ```

     `status` อ่านอย่างเดียว · `apply` สร้างตาราง · `guests` เปิดให้เข้าโดยไม่ต้องสมัครสมาชิก เสร็จแล้วแนะนำให้ผู้ใช้ลบ token ทิ้งใน Supabase
   - **ผู้ใช้ทำเอง:** รันไฟล์ใน `supabase/migrations` ทีละไฟล์เรียงตามชื่อใน SQL Editor แล้วเปิด **Allow anonymous sign-ins** กับเพิ่มเพดาน anonymous sign-ins เป็น 200 ต่อชั่วโมงในหน้า Authentication เพราะทุกคนที่ใช้ Wi-Fi เดียวกันนับรวมกัน
5. **ตรวจ** `npm run doctor` ต้องขึ้น ✓ ทุกข้อที่จำเป็น แล้ว `npm run dev` ลองตามลำดับในแบบที่ 1
6. **ขึ้น Vercel** ให้ผู้ใช้ Import fork ของเขาใน Vercel ใส่ค่าทุกบรรทัดจาก `.env.local` ใน Environment Variables ก่อนกด Deploy ห้ามใส่ `.env.tools.local`
7. **ลองจริง** เปิดเว็บบนคอมที่ต่อทีวี สร้างห้อง ใช้มือถือสแกน QR จองเพลง กดเริ่ม และกดเชียร์ดูว่าขึ้นทีวี

**เพิ่มได้ทีหลัง**
- **ปุ่มค้นใน YouTube:** ใส่ `SUPABASE_SECRET_KEY` กับ `YOUTUBE_API_KEY` ให้ครบทั้งคู่ ทั้งใน `.env.local` และ Vercel แล้ว Redeploy
- **คลังเพลงใหญ่ขึ้น:** ชุดแจกมาพร้อม 68 เพลง เพื่อนวางลิงก์ YouTube เองได้เสมอ ถ้าอยากได้ราว 8,000 เพลง รัน `node --env-file=.env.local scripts/add-songs.mjs --channel` ดึงรายชื่อเพลงจากช่อง GMM Karaoke ด้วยคีย์ YouTube ของผู้ใช้เอง แล้ว commit และ push YouTube ให้รันซ้ำทุก 30 วันเพื่อให้ข้อมูลเป็นปัจจุบัน

## อาการที่พบบ่อย

| อาการ | สาเหตุและทางแก้ |
|---|---|
| PowerShell ขึ้น "running scripts is disabled on this system" | Windows ปิดไม่ให้รัน `npm.ps1` ใช้ `npm.cmd` แทน `npm` เช่น `npm.cmd install` ไม่ต้องแก้นโยบายของเครื่อง |
| หน้าเว็บขึ้น "ยังไม่ได้ใส่ค่า Supabase" | ยังไม่มีสองค่าแรก หรือใส่ใน Vercel แล้วยังไม่ได้ Redeploy ค่าที่ขึ้นต้นด้วย `NEXT_PUBLIC_` ฝังตอน build |
| "ระบบยังไม่ได้เปิดให้เข้าแบบไม่สมัครสมาชิก" | ข้อ 4 ส่วน anonymous sign-ins |
| "ยังไม่ได้ติดตั้งฐานข้อมูล" | ข้อ 4 รัน `npm run doctor` จะบอกว่าขาดไฟล์ไหน |
| "มีคนเข้าพร้อมกันเยอะ" | เพดาน anonymous sign-ins ยังเป็น 30 ต่อชั่วโมง เพิ่มเป็น 200 ในหน้า Authentication → Rate Limits `doctor` มองไม่เห็นค่านี้ `node scripts/db.mjs status` มองเห็น |
| ใช้ได้อยู่ดีๆ แล้วติดต่อไม่ได้ | Supabase แพ็กเกจฟรีพักโปรเจกต์ที่ไม่ได้ใช้ 1 สัปดาห์ เข้าไปกด Restore ก่อนวันงาน |
| ไม่มีปุ่มค้นใน YouTube | ปกติ ถ้ายังไม่ได้ใส่คีย์ทั้งสองค่า |
| คลิปไม่เล่นเองบนทีวี | เบราว์เซอร์ต้องการคลิก 1 ครั้งก่อน กดปุ่มที่ขึ้นบนจอ ถ้าใช้มือถือเป็นจอให้แตะที่ตัวคลิป |

# ส่วน ข: แก้โค้ด

พฤติกรรมและหน้าตาที่ตกลงไว้อยู่ใน [docs/design/DESIGN.md](docs/design/DESIGN.md) อ่านก่อนแก้หน้าจอ

## 1. ใครทำอะไรได้

| | ทีวี | เจ้าของห้อง | คนร้องเพลงนั้น | เพื่อน | คนนอก |
|---|---|---|---|---|---|
| เห็นห้อง | ✓ | ✓ | ✓ | ✓ | – |
| จองเพลง | – | ✓ | ✓ | ✓ | – |
| ลบเพลงที่รออยู่ | – | ทุกเพลง | ของตัวเอง | – | – |
| ลัดคิว เลือกตามคิวหรือสุ่ม | – | ✓ | – | – | – |
| หยุด เริ่มใหม่ ข้าม เลื่อนเพลง ย่อคลิป | ✓ | ✓ | ✓ | – | – |
| เปลี่ยนฉาก ส่งเวลาเพลง | ✓ | – | – | – | – |
| ดูคลิปในมือถือตัวเอง | – | ✓ | ✓ | ✓ | – |
| เชียร์ ส่งข้อความขึ้นทุกจอ | – | ✓ | ✓ | ✓ | – |
| ให้คะแนน | – | ✓ | – | ✓ | – |
| จับเวลาเนื้อร้อง | – | ✓ | ✓ | ✓ | – |
| เปลี่ยนจอทีวี | – | ✓ | – | – | – |
| ปิดห้อง | ✓ | ✓ | – | – | – |

เจ้าของห้องใช้มือถือตัวเองเป็นจอได้ (`ScreenSheet`) มือถือเครื่องนั้นเข้าระบบ 2 คนพร้อมกัน คือเป็นทีวีและเป็นเจ้าของ (`Seat` ใน `lib/backend.ts`) สิทธิ์ตามตารางนี้จึงไม่เปลี่ยน

## 2. เทคโนโลยี

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind v4 · Supabase (Postgres, Realtime, Anonymous Auth) ·
Radix Dialog · next-themes · lucide · sonner · YouTube IFrame Player · LRCLIB · Vercel (`sin1`)

## 3. โครงไฟล์

```
app/            หน้าเว็บ และ api/ (songs, video, search, lyrics)
components/tv    จอทีวี        components/phone  จอมือถือ        components/ui  ชิ้นส่วนร่วม
lib/            backend (เรียกฐานข้อมูล) · useRoom (สถานะห้อง) · copy (ข้อความ) · problems (ข้อความ error)
data/songs.json คลังเพลง เพิ่มด้วย scripts/add-songs.mjs
supabase/migrations   ฐานข้อมูลทั้งหมด
tests/          กฎฐานข้อมูล (node --test)      tests/e2e  หลายเครื่องพร้อมกัน (Playwright)
```

## 4. ฐานข้อมูล

ทุกตารางอยู่ใน `private` เปิด RLS และไม่ให้สิทธิ์ใครเลย เบราว์เซอร์เรียกได้เฉพาะฟังก์ชันใน `public`
ที่อยู่ในรายการท้ายไฟล์ migration ทุกฟังก์ชันตรวจเองว่าใครเรียก

`settings` เพดานต่างๆ (แถวเดียว) · `rooms` · `members` · `songs` · `votes` · `search_cache` · `search_log`

- **แก้ฐานข้อมูล = เพิ่มไฟล์ migration ใหม่** ไม่แก้ไฟล์เดิมหลังจากเจ้าของรันไปแล้ว
- **ติดตั้งและอัปเดตฐานข้อมูลด้วย** `node scripts/db.mjs` รัน `status` ก่อนทุกครั้ง และให้เจ้าของยืนยันชื่อโปรเจกต์ก่อน `apply` ครั้งแรก
- **อย่างอื่นในโปรเจกต์ Supabase ห้ามแตะโดยไม่ได้สั่ง** เช่น ตั้งค่า Auth หรือข้อมูลที่มีอยู่
- **Realtime ส่งจากฐานข้อมูลเท่านั้น** ช่อง `room:<id>` ถึงทุกคนในห้อง ช่อง `tv:<id>` ถึงทีวีอย่างเดียว เบราว์เซอร์ส่งเองไม่ได้
- **โควตา:** แพ็กเกจฟรีมี 200 เครื่องพร้อมกัน 100 ข้อความ/วินาที 2 ล้านข้อความ/เดือน ห้ามส่งอะไรทุกวินาที ข้อความหนึ่งถึงห้องเต็มนับ 13 เชียร์จึงไปทีวีก่อน แล้วทีวีรวบส่งต่อทุก 1.5 วินาที (`useRelay`) ทีวีส่งเวลาทุก 15 วินาทีแล้วมือถือนับต่อเอง คลิปในมือถือ (`Watch`) ก็เดินตามนาฬิกานี้
- **ค้น YouTube ได้ 100 ครั้ง/วันรวมทุกห้อง** เว็บหยุดเองที่ 90 และคนละ 8 ครั้ง จึงต้องกดปุ่มค้นเอง ห้ามค้นทุกครั้งที่พิมพ์

## 5. กฎของโค้ด

- ข้อความบนจอเป็นภาษาไทย อยู่ใน `lib/copy.ts` และ `lib/problems.ts` ไอคอนใช้ lucide ไม่ใช้อีโมจิ
- ทุกการเรียกฐานข้อมูลผ่าน `call()` ซึ่งแปลง error ให้แล้ว ห้ามกลืน error เงียบๆ
- ทุกหน้าที่โหลดข้อมูลมีครบ 4 สถานะ: กำลังโหลด ว่าง ผิดพลาดพร้อมปุ่มลองใหม่ และปกติ
- เวลาเที่ยงคืนคิดเป็นเวลาไทยเสมอ (`lib/newyear.ts`) Vercel ใช้เวลา UTC
- ห้ามวางอะไรทับตัวเล่น YouTube และห้ามซ่อนคลิปแล้วเอาแต่เสียง ผิดเงื่อนไขของ YouTube ถ้าต้องโชว์อะไรตอนร้องให้คลิปย่อหลบ (คลาส `cheering`) บนมือถือทุกอย่างอยู่ในกล่อง `.under` ใต้คลิป แผ่นเลื่อนเปิดในนั้นผ่าน `Place`
- **ห้ามใส่เนื้อเพลงลงใน repo** เนื้อมาจาก LRCLIB ตอนใช้งานเท่านั้น
- ไม่ใส่ค่าลับใน repo ค่าอยู่ใน `.env.local` ซึ่ง git ไม่เก็บ และห้ามเปิดอ่านไฟล์นั้น ใช้ `npm run doctor` ดูว่ามีค่าครบไหม

## 6. ตรวจงาน

| เมื่อ | คำสั่ง |
|---|---|
| จบทุกงาน | `npm run typecheck` · `npm test` |
| แตะสิทธิ์หรือการซิงก์ | เพิ่ม `npm run build` · `npm run e2e` (ใช้ Chrome ในเครื่อง ราว 4 นาที) |

ตารางตรวจรับงานอยู่ใน [docs/test-plan/karaoke.md](docs/test-plan/karaoke.md) ชื่อเทสต์ใน `tests/e2e` ขึ้นต้นด้วยรหัสแถว

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
