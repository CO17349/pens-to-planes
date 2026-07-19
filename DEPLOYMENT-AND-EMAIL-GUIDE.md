# Pens To Planes — final deployment and email checklist

## 1. Local website
```bash
npm install
npm run dev
npm run build
```

`npm run dev` tests the frontend. Vite alone does not run the Vercel Function in `api/contact.js`.

## 2. Create the new Vercel project
1. Create a new GitHub repository and push this project.
2. In Vercel choose **Add New → Project**, import the repository, and select Vite.
3. Build command: `npm run build`; output directory: `dist`.
4. Deploy first on the generated `*.vercel.app` address.

## 3. Configure Resend
1. Create/sign in to Resend.
2. Add the exact sending domain `penstoplanes.com` (or deliberately use a subdomain and change both `from` addresses in `api/contact.js`).
3. Add every DNS record shown by Resend at the DNS provider that controls the active nameservers.
4. Wait until Resend reports **Verified**.
5. Create a production API key.
6. In the NEW Vercel project: Settings → Environment Variables → add `RESEND_API_KEY` to Production, Preview and Development.
7. Redeploy after saving the variable.

## 4. Test the API before moving the domain
Open:
`https://YOUR-NEW-PROJECT.vercel.app/api/contact`

Expected JSON includes:
```json
{"ok":true,"resendConfigured":true}
```

Then submit the form on the `vercel.app` website. Check Vercel Runtime Logs and Resend Emails.

## 5. Move penstoplanes.com from the old Vercel project
1. Keep the old project live while testing the new `vercel.app` deployment.
2. In the old Vercel project open Settings → Domains.
3. Remove `penstoplanes.com` and `www.penstoplanes.com` from the old project.
4. Immediately open the NEW project's Settings → Domains and add both domains.
5. Vercel will usually reuse the existing DNS records because the registrar/DNS target remains Vercel. If Vercel displays new A/CNAME/TXT requirements, copy those exact records into GoDaddy DNS.
6. Set `penstoplanes.com` as primary and redirect `www` to it.
7. Verify SSL and test `/api/contact` again on the custom domain.

## 6. Required end-to-end result
- Owner notification arrives at `ripjeet7777@gmail.com`.
- Visitor confirmation arrives from `team@penstoplanes.com`.
- Website displays the successful confirmation message.
- Vercel Runtime Logs show `OWNER_EMAIL_SENT` and `VISITOR_EMAIL_SENT`.

## If email fails
- `/api/contact` showing the homepage means a catch-all rewrite is swallowing the function. This project intentionally has no catch-all `vercel.json`.
- `resendConfigured:false` means the key is absent from that deployment; add it and redeploy.
- A 403 mentioning domain verification means the `from` domain and Resend verified domain do not match.
- Check Resend → Emails and Vercel → Runtime Logs for the exact response.
