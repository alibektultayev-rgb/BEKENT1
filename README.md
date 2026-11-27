# MediAssist AI

MediAssist AI — React/Vite va Tailwind CSS frontend, Node.js/Express backend, PostgreSQL ma’lumotlar bazasi va JWT autentifikatsiyasidan iborat alohida frontend/backend loyihasi.

## Talablar

- Node.js 20+ болон npm
- PostgreSQL 13+ (pgAdmin 4 faqat boshqarish va SQL bajarish uchun ishlatiladi)
- AI chat va hujjat tahlili uchun Gemini API kaliti

## O‘rnatish

1. `D:\bekent1` papkasida `npm install`, keyin `npm run install:all` buyrug‘ini bajarib root, backend va frontend bog‘liqliklarini o‘rnating.
2. `mediassist-backend/.env.example` faylidan `mediassist-backend/.env` yarating. `DATABASE_URL`, kamida 32 belgili maxfiy `JWT_SECRET` va zarur bo‘lsa `AI_API_KEY` qiymatlarini kiriting.
3. `mediassist-frontend/.env.example` faylidan `mediassist-frontend/.env` yarating. Lokal standart qiymat: `VITE_API_URL=http://localhost:5000/api`.
4. pgAdmin 4 orqali PostgreSQL bazasini yarating va backend sxemasini bajaring (quyidagi ko‘rsatmalarga qarang).
5. Root papkada `npm run dev` buyrug‘ini bajaring. Frontend: `http://localhost:5174`, backend: `http://localhost:5000`.

Alohida ishga tushirish: `npm run dev:web` yoki `npm run dev:api`. Backend uchun `DATABASE_URL` va ishlayotgan PostgreSQL kerak; baza mavjud bo‘lmasa frontend ochiladi, ammo API orqali ma’lumot olinmaydi.

## pgAdmin 4 va PostgreSQL

1. pgAdmin 4’ni ochib, Browser panelidagi **Servers** ustiga bosing.
2. **Register > Server…** ni tanlang. General bo‘limida nom kiriting (masalan, `Local PostgreSQL`); Connection bo‘limida Host `localhost`, Port `5432`, Maintenance database `postgres` va PostgreSQL foydalanuvchi ma’lumotlarini kiriting.
3. Serverga ulang, **Databases** ustiga o‘ng tugma bosing va **Create > Database…** orqali `mediassist_ai` bazasini yarating.
	Query Tool’ni `postgres` maintenance bazasida ochib, muqobil ravishda quyidagini bajaring (bu buyruqni `mediassist_ai` ichida emas, `postgres` ichida ishlating):

```sql
CREATE DATABASE mediassist_ai;
```

4. `mediassist_ai` bazasini tanlab **Tools > Query Tool** oynasini oching.
5. `mediassist-backend/src/database/schema.sql` faylining barcha SQL buyruqlarini Query Tool’da ochib Execute (⚡ / F5) qiling. Muqobil: `.env` ichidagi `DATABASE_URL` ni `postgresql://<user>:<password>@localhost:5432/mediassist_ai` qilib, backend papkasida `npm run db:init` buyrug‘ini bajaring.
6. Query Tool’da quyidagini bajarib asosiy jadvallarni tekshiring:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;
```

Asosiy jadvallar: `users`, `user_profiles`, `appointments`, `health_records`, `reminders`, `ai_conversations`, `ai_messages`; qo‘shimcha ravishda allergies, medications, documents, reports va audit jadvallari ham yaratiladi. Eski `health_profiles` va `medical_history` nomlari moslik view’lari sifatida qoladi. `/api/users/profile` va `/api/health-records` faqat tizimga kirgan foydalanuvchining yozuvlariga murojaat qiladi. pgAdmin PostgreSQL’ni boshqaradi; Express backend esa `pg` pool orqali bazaga bevosita ulanadi.

## Muhit o‘zgaruvchilari

Backend sozlamalari `mediassist-backend/.env.example` faylida:

- `DATABASE_URL`: PostgreSQL ulanish satri
- `JWT_SECRET`: kamida 32 belgili maxfiy tasodifiy kalit
- `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS`, `PORT`
- `AI_API_KEY`, `AI_MODEL`: AI funksiyalari uchun
- `FRONTEND_URL=http://localhost:5174`

Frontend sozlamasi `mediassist-frontend/.env.example` faylida:

- `VITE_API_URL=http://localhost:5000/api`

Parol, baza maxfiy so‘zi yoki AI kalitini frontend kodi yoki muhit o‘zgaruvchilariga kiritmang. `.env` fayllari Git tomonidan e’tiborsiz qoldiriladi.

## API yo‘llari

Muvaffaqiyatli va xato JSON javoblari `{ success, message, data }` shaklida; tekshiruv tafsilotlari `errors` maydonida qaytadi. Himoyalangan endpointlar `Authorization: Bearer <JWT>` yoki HttpOnly `token` cookie qabul qiladi. Frontend JWT’ni browser storage’da saqlamaydi, HttpOnly cookie session’dan foydalanadi.

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- `GET /api/users/profile`, `PUT /api/users/profile`
- `GET|POST /api/appointments`, `GET|PUT|DELETE /api/appointments/:id`
- `GET|POST /api/health-records`, `GET|PUT|DELETE /api/health-records/:id`
- `GET|POST /api/reminders`, `GET|PUT|DELETE /api/reminders/:id`
- `POST /api/ai/chat`, `GET /api/ai/conversations`, `GET /api/ai/conversations/:id`
- Нэмэлт: `/api/health/profile`, `/api/health/history`, `/api/health/allergies`, `/api/health/medications`, `/api/documents`, `/api/reports`

Barcha shaxsiy yozuvlar autentifikatsiyadan o‘tgan foydalanuvchi ID’si bilan cheklanadi. AI funksiyalari uchun `AI_API_KEY` kerak.

## Postman orqali sinash

`mediassist-backend/MediAssist-AI.postman_collection.json` faylini Postman’ga import qiling. `baseUrl` — `http://localhost:5000`. Avval Register yoki Login so‘rovini yuborib token oling, keyin himoyalangan so‘rovlarni bajaring.

## Render’da deploy qilish

Root papkadagi `render.yaml` Render Blueprint’ini ta’riflaydi: `mediassist-api` Node web service, `mediassist-frontend` static site va `mediassist-db` PostgreSQL bazasi. GitHub’dagi `alibektultayev-rgb/BEKENT1` repository uchun Render Dashboard’da **New > Blueprint** tanlab repository’ni ulang va `render.yaml` resurslarini deploy qiling. API startidan oldin `npm run db:init` sxemani bazaga qo‘llaydi. Render `JWT_SECRET` ni o‘zi generatsiya qiladi.

Render yangi servis nomlari global bo‘lgani uchun URL’ga suffix qo‘shishi mumkin. Hozirgi deploy manzillari: frontend `https://mediassist-frontend-oanj.onrender.com`, API `https://mediassist-api-2c3x.onrender.com`; tekshirish: `https://mediassist-api-2c3x.onrender.com/health`. AI chat va hujjat tahlili uchun Render API service’ining Environment bo‘limiga `AI_API_KEY` qo‘shib, qayta deploy qiling.

Render’ning bepul web service’i ma’lum vaqt ishlatilmasa uxlab qolishi va keyingi so‘rovda sekinroq javob berishi mumkin. Bepul PostgreSQL’ning saqlash muddati va limitlarini deploy paytida Render Dashboard’da tekshiring; doimiy production ma’lumotlari uchun pullik database rejasini tanlang.

## Test va build

- Barcha testlar: root papkada `npm test` yoki backend papkasida `npm test`
- Frontend production build: root papkada `npm run build`

AI chat va OCR/PDF tahlili haqiqiy Gemini kalitini talab qiladi. AI javoblari faqat ma’lumot berish uchun, shifokor tashxisi yoki davolash tavsiyasining o‘rnini bosmaydi.