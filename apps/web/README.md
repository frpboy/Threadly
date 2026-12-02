# Threadly Web

Production Next.js app for Threadly. See the repo root `README.md` for the full guide.

```bash
cp .env.example .env.local   # set DATABASE_URL, AUTH_SECRET, ADMIN_SECRET
npm install
npx prisma migrate deploy
npm run dev                  # http://localhost:3000
npm run build                # production build
```
