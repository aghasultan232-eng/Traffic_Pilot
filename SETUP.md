# Traffic Pilot — 10-Minute Setup & Handoff Guide

Welcome! This guide walks you through deploying and white-labeling **Traffic Pilot** for your agency with zero code changes.

---

## What You Need Before Starting

1. **GitHub account** (to host your private copy of this source code)
2. **MongoDB Atlas account** (free M0 cluster stores audit reports, 7-day competitor cache, and lifetime free-trial records)
3. **Hosting account**: **Vercel** (recommended — serves both frontend and API on one domain with no credit card required) or **Render** (`render.yaml` included)
4. **API keys** (all server-side only — never exposed to visitors):
   - **Serper.dev** (`SERPER_API_KEY`) — required for Top 10 Google Competitor Intelligence
   - **Google Gemini** (`GEMINI_API_KEY`) — recommended for AI-generated fix suggestions & competitor gap plans
   - **Google PageSpeed Insights** (`PAGESPEED_API_KEY`) — optional, increases Core Web Vitals quota

---

## Step 1: Set Up MongoDB Atlas (3 minutes)

1. Create a free cluster in [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Under **Database Access**, create a database user with **Read and write to any database** permissions.
3. Under **Network Access**, add `0.0.0.0/0` (required for Vercel / Render serverless outbound IPs).
4. Click **Connect → Drivers → Node.js** and copy your connection string (`MONGODB_URI`).
   - Replace `<db_password>` with your database user's password (URL-encode special characters like `@`, `#`, `:`, `/`).

---

## Step 2: Deploy on Vercel (Recommended — 3 minutes)

1. Push this source code to your own **private GitHub repository**.
2. Go to [vercel.com/new](https://vercel.com/new) and import that repository.
3. Vercel automatically detects the preset from `vercel.json` (**Vite** frontend + `/api/index.ts` serverless backend, `maxDuration: 300s`).
4. Open **Environment Variables** and add the keys listed in Step 3.
5. Click **Deploy**.
6. Once deployed, verify health at:
   `https://YOUR-VERCEL-DOMAIN/api/health`
   Confirm you see `"ok": true` and `"mongodbConnected": true`.

### Alternative: Deploy on Render

A clean `render.yaml` Blueprint is included. Connect your repository in Render, choose **Blueprint**, fill in the prompted secrets, and deploy. Health check runs automatically at `/api/health`.

---

## Step 3: Environment Variables Reference

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | **Yes** | MongoDB Atlas connection string |
| `TRIAL_SECRET` | **Yes** | Random 32+ char secret for signing cookies & hashing visitor IPs (`openssl rand -hex 32`) |
| `NODE_ENV` | **Yes** | Set to `production` |
| `APP_URL` | Recommended | Your live public URL (e.g. `https://audit.youragency.com`) |
| `SERPER_API_KEY` | Recommended | Enables live Google SERP discovery for Top 10 Competitor Intelligence |
| `GEMINI_API_KEY` | Recommended | Enables AI recommendations & competitor gap synthesis |
| `PAGESPEED_API_KEY` | Optional | Higher quota for Google PageSpeed Insights / Core Web Vitals |
| `BRAND_NAME` | Optional | Your agency name shown in header, page title, footer, and PDF reports |
| `BRAND_TAGLINE` | Optional | Subtitle shown in browser `<title>` |
| `CTA_LABEL` | Optional | Label for the CTA button shown after a public free trial ends (default: `Get Full Access`) |
| `CTA_URL` | Optional | `https://`, `http://`, or `mailto:` URL (e.g. Calendly booking link or contact page) |
| `CONTACT_EMAIL` | Optional | Shown in footer, full-access modal, and exported PDF footer |
| `AGENCY_ACCESS_KEY` | Optional | Enables unlimited staff audits via a discreet **Staff access** link in the footer |
| `MAX_CRAWL_PAGES` | Optional | Internal pages crawled per audit (`1–25`, default `5`) |

> **Important:** After changing any Environment Variable in Vercel or Render, trigger a **Redeploy** so the new values take effect.

---

## Step 4: White-Labeling & Agency Staff Mode

### White-Label Branding
Set `BRAND_NAME`, `BRAND_TAGLINE`, `CTA_LABEL`, `CTA_URL`, and `CONTACT_EMAIL` in your host's Environment Variables. No code edits or rebuild scripts are needed — the web header, browser tab, lead-gen CTA button, and downloadable **PDF reports** update automatically.

### Agency Staff Unlimited Mode
Public visitors receive **1 lifetime free website audit** (enforced server-side via MongoDB + signed cookie + hashed IP/fingerprint).

If you set `AGENCY_ACCESS_KEY` to a strong passcode:
- A discreet **Staff access** link appears in the footer.
- Team members enter the passcode once to unlock an `HttpOnly` signed session cookie (`tp_agency`).
- While signed in, staff can run **unlimited client audits** across any target market without consuming public trial records.
- If `AGENCY_ACCESS_KEY` is left blank, the staff link is completely hidden.

---

## Step 5: Built-In Exports & Target Markets

- **Target Market Selector**: Choose **United States, United Kingdom, Canada, Australia, Pakistan, UAE, India, Germany, or France** before running an audit. Competitor discovery queries Google (`gl`/`hl`) for that exact market and caches reports per `(domain, market)` for 7 days.
- **PDF Report Download**: Branded full audit + Competitor Intelligence PDF generated client-side.
- **CSV Exports**: One-click formula-safe CSV downloads for **Technical Issues** and **Top 10 Competitors**.

---

## Local Development

```bash
npm install
cp .env.example .env
# Fill in your MongoDB & API keys inside .env
npm run dev
```

App runs on `http://localhost:3000`.

---

## Buyer Handoff Checklist

Before transferring ownership to the buyer (or going live as the buyer):

- [ ] Buyer has created their **own** private GitHub repository (source code transferred)
- [ ] Buyer has created their **own** MongoDB Atlas cluster & `MONGODB_URI`
- [ ] Buyer has generated a fresh `TRIAL_SECRET` and `AGENCY_ACCESS_KEY`
- [ ] Buyer has replaced `SERPER_API_KEY`, `GEMINI_API_KEY`, and `PAGESPEED_API_KEY` with their own keys
- [ ] Seller has **revoked/rotated** any old API keys and database passwords used during demo
- [ ] Verified `/api/health` returns `"ok": true, "mongodbConnected": true`
- [ ] Verified custom domain (optional), `BRAND_NAME`, `CTA_URL`, and `CONTACT_EMAIL` on live URL
- [ ] Tested one audit end-to-end, PDF download, and CSV export
