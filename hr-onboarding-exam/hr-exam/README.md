# ระบบแจ้งเตือนและสอบวัดผลพนักงานตามอายุงาน (HR Onboarding Exam)

Next.js 16 + Neon Postgres + LINE Messaging API, deploy บน Vercel

## Environment variables (ตั้งใน Vercel)
- `DATABASE_URL` – Neon connection string
- `ADMIN_PASSWORD` – รหัสผ่านเข้าหน้า /admin
- `CRON_SECRET` – Vercel Cron ใช้เรียก /api/cron/daily (ทุกวัน 08:00 น.)
- `LINE_CHANNEL_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN` – จาก LINE Developers (Messaging API)
- `APP_URL` (ไม่บังคับ) – โดเมนจริง ถ้าใช้ custom domain

## การทำงาน
- ทุกวัน 08:00 น. ระบบหาพนักงานที่อายุงานครบ 7/14/30/60/90/119 วัน สุ่มข้อสอบจากคลังของชุดนั้น แล้วส่งลิงก์ทาง LINE
- ปรนัยตรวจอัตโนมัติ, อัตนัยเข้าคิวให้ HR ตรวจที่ /admin/grading
- พนักงานผูก LINE โดยพิมพ์รหัส 6 หลักใน LINE OA, HR ลงทะเบียนรับแจ้งเตือนด้วย `HR <รหัส 8 หลัก>`
