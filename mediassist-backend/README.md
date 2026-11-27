# MediAssist AI Backend

Express and PostgreSQL API for patient accounts, health records, documents, appointments, reminders, reports, and educational AI conversations.

## Requirements

- Node.js 20 or newer
- PostgreSQL 13 or newer
- A Google Gemini API key to use AI chat and document analysis

## Setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and a private `JWT_SECRET` of at least 32 characters. Set `AI_API_KEY` to enable AI features.
3. Create the PostgreSQL database named in `DATABASE_URL`.
4. Run `npm run db:init` to apply `src/database/schema.sql`.
5. Run `npm start` for the API, or `npm run dev` while developing.

The API listens on port 5000 by default. `FRONTEND_URL` controls the additional allowed browser origin. Uploaded files are stored under `UPLOAD_PATH` (default `./uploads`) and are intentionally excluded from version control.

## Tests

Run `npm test`. The HTTP tests mock PostgreSQL and do not require a live database. AI and document-analysis calls require credentials and are not exercised by the unit tests.

## API

All JSON responses use `{ "success", "message", "data" }`; validation details are returned in `errors`. Protected routes accept `Authorization: Bearer <token>` or the `token` HttpOnly cookie.

- `GET /health`
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- `GET /api/users/profile`, `PUT /api/users/profile`
- `GET|POST /api/health-records`, `GET|PUT|DELETE /api/health-records/:id`
- `POST /api/ai/chat`, `GET /api/ai/conversations`, `GET|DELETE /api/ai/conversations/:id`, `POST /api/ai/conversations/:id/clear-memory`
- `GET|POST /api/documents`, `GET|DELETE /api/documents/:id`, `POST /api/documents/:id/analyze` (upload field: `document`)
- `GET|POST /api/appointments`, `GET|PUT|DELETE /api/appointments/:id`
- `GET|PUT /api/health/profile`; CRUD endpoints for `/api/health/history`, `/api/health/allergies`, and `/api/health/medications`
- CRUD endpoints for `/api/reminders`
- `GET|POST /api/reports`, `GET|DELETE /api/reports/:id`

All patient-owned records are scoped to the authenticated user. Canonical profile/history tables are `user_profiles` and `health_records`; `health_profiles` and `medical_history` are backward-compatible views. Uploaded files are limited to PDF, JPEG, and PNG, with a default maximum size of 10 MiB.

## Medical information

AI output is intended for general education and document explanation, not diagnosis or treatment. It must not replace advice from a qualified healthcare professional. Do not store real patient information in development or test environments unless those environments have the required privacy and security controls.