# Pens To Planes Website v4

## Run locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
npm run preview
```

## Important email setup
There is intentionally NO catch-all `vercel.json`; the previous rewrite could swallow `/api/contact` and return the SPA instead of the Function.

1. In Resend, verify the exact domain `penstoplanes.com`.
2. Create a Resend API key.
3. In Vercel Project → Settings → Environment Variables add `RESEND_API_KEY` for Production and Preview.
4. Redeploy after adding/changing the variable.
5. Open `https://penstoplanes.com/api/contact`. It must return JSON with `resendConfigured: true`.
6. Submit the form and inspect Vercel Runtime Logs for `OWNER_EMAIL_SENT`, `VISITOR_EMAIL_SENT`, or the exact Resend error.

The API sends form details to `ripjeet7777@gmail.com` and sends the visitor a confirmation from `team@penstoplanes.com`.

## Deployment
Import this repository into Vercel as a Vite project. Build command: `npm run build`; output: `dist`.
