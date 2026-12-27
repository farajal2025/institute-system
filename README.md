# Institute System — Starter Infrastructure

الهيكل الأساسي للمنظومة ويضم:
- **PostgreSQL 16** (قاعدة البيانات)
- **Redis 7** (التخزين المؤقت والجلسات)
- **Backend** (Node.js + Express + TypeScript على المنفذ `4000`)

## التشغيل المحلي السريع

1. انسخ ملف المتغيرات البيئية:
   ```bash
   cp .env.example .env
   cp backend/.env.example backend/.env
   ```
2. عدّل القيم الحساسة (كلمة مرور قاعدة البيانات و`JWT_SECRET`) داخل `.env`.
3. شغّل الخدمات عبر Docker Compose:
   ```bash
   docker compose up --build -d
   ```
4. تحقق من حالة الخادم:
   ```bash
   curl http://localhost:4000/api/health
   ```
