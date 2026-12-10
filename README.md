# Pens To Planes — website

Static site (`public/`) plus one Vercel function (`api/contact.js`) that emails enquiries through Resend.
There is no build step and no dependency to install.

## Layout

| Path | What it is |
| --- | --- |
| `public/index.html` | The page, including the enquiry form markup |
| `public/ptp/` | Scene, demos, styles. `contact.css` and `contact.js` are the enquiry form |
| `api/contact.js` | `POST /api/contact`: validates (name and phone required, email optional), sends the enquiry to the team and, if an email was given, a confirmation to the sender |
| `vercel.json` | Serves `public/` as-is, sets security headers |

## Ways into the form

The fixed "Talk to us" button, a click on the paper plane, the header link, the footer link, and the address `/#talk`.
Any element with `data-enquire="<name>"` opens it; the name is reported in the team email as where the form was opened from.

## Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Required | Default |
| --- | --- | --- |
| `RESEND_API_KEY` | yes | — |
| `CONTACT_TO` | no | `team@penstoplanes.com` (several inboxes: separate with commas) |
| `CONTACT_FROM` | no | `Pens To Planes <team@penstoplanes.com>` (must be on a domain verified in Resend) |
| `CONTACT_REPLY_TO` | no | `team@penstoplanes.com` (where replies to the confirmation email go) |

## Spam protection

A hidden field, a minimum time to fill the form, an origin check (only penstoplanes.com and this project's
Vercel addresses may post), and a limit of 5 enquiries per address per 10 minutes on each running instance.
