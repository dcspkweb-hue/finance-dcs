# Dubai Mutual Funds CRM: Gmail-only AI investor desk (demo)

> **Notice:** This repository and all of its contents are **private property**. Unauthorized copying, distribution, or use is strictly prohibited.

This demo CRM is for a fund manager in Dubai. It offers **mutual funds only**, and **all written communication happens by Gmail**: no WhatsApp, no social media. A **Google Meet** meeting (with a Google Calendar invite) is booked only when the client asks for one. Every lead and email is also logged to **Google Sheets**.

```
Investor email ─► Gmail ─► n8n (AI classifier + 2 AI agents) ─► Postgres (fin schema) ─► Next.js portal
                     ▲                                                                       │
                     └──────────── replies / approved drafts / follow-ups ◄──────────────────┘
```

## What's inside

| Folder | What it is |
|---|---|
| `database/01_schema.sql` | Tables plus all the logic: lead upsert, AI field merge, scoring, handoffs, follow-up picker |
| `database/02_demo_seed.sql` | 14 fictional Dubai investors (optional, for the demo). You can run it again to reset |
| `n8n/Dubai_Mutual_Funds_CRM_Gmail_Demo.json` | The n8n workflow (85 nodes) |
| `google-sheet/Mutual Funds CRM - Google Sheet Template.xlsx` | Template for Google Sheets: Dashboard (formulas), Leads, Email Log, Meetings, Handoffs |
| `portal/` | Next.js 16 portal: dashboard, investors, pipeline, inbox, handoffs, settings |

## How the AI works

1. **Gmail Trigger** runs every minute and picks up unread inbox mail. Automated mail and newsletters are skipped.
2. A new sender goes to the **Classifier**, which picks one of: `fund_enquiry`, `investor_service` or `spam`.
3. **Funds Agent** (new investors) asks one question per email about goal, lump sum or monthly plan, amount, horizon, risk comfort and Sharia preference. It explains which fund *categories* fit that kind of profile and saves everything to the CRM. When the person is ready to invest, it hands them to the team as **Urgent** so the team can send the secure application/KYC link.
4. **Investor Service Agent** (existing investors) handles statements, redemptions, switches and bank-detail changes. Every one of these is a handoff, and redemptions and bank changes are urgent. The AI never says a request has been processed.
5. **Auto-send ON** means the AI replies in the same Gmail thread. **OFF** means the reply is saved as a draft and waits in the portal under Inbox → Needs approval.
6. **Follow-ups**: every hour during Dubai office hours, a prospect who has gone quiet for 2+ days gets up to 2 polite follow-ups.
7. **Alerts**: hot leads and handoffs are emailed to the alert email.
8. **Google Meet**: the AI never suggests a meeting itself. When a client asks for a meeting or call, the AI:
   - asks for the day and time,
   - checks Google Calendar,
   - confirms the slot with the client,
   - creates a 30-minute event with a Meet link and invites the client,
   - logs it in the CRM,
   - emails the Meet link to the client.
9. **Google Sheets**:
   - Every processed email adds a row to the `Email Log` tab, and the lead is updated in the `Leads` tab.
   - Every 15 minutes the `Meetings` and `Handoffs` tabs are synced.

**Compliance guardrails** (in the prompts):
- No personal advice and no NAVs, returns or fees.
- Every time a fund is mentioned, the risk line is added: *"All investments carry risk…"*.
- The AI never asks for a passport, Emirates ID or bank details by email.
- On an AML red flag the lead is flagged and auto-reply is held (no tipping-off).

## Setup

### 1. Database (Railway Postgres, the same one you already use)
Run both files in the Railway → Postgres → Query tab:
```
database/01_schema.sql      (required)
database/02_demo_seed.sql   (optional demo data)
```
Everything lives in a separate `fin` schema, so your DCS `crm` schema is not touched.

### 2. Google Sheet
1. Upload the Excel template to Google Drive.
2. Open it with Google Sheets and save it as a Google Sheet (File → Save as Google Sheets).
3. Copy the Sheet ID from the URL: `docs.google.com/spreadsheets/d/<SHEET_ID>/edit`.
4. Do not change tab names or row-1 headers. Delete the demo rows before going live.

### 3. n8n
1. Import the workflow from Workflows → Import from file.
2. **Connect a SEPARATE demo Gmail** credential to all 10 Gmail nodes. Do NOT use the DCS inbox, or the AI will start replying to DCS customers.
3. Connect a Google Calendar credential to the 4 calendar tools and a Google Sheets credential to the 4 sheet nodes. Use the same demo Google account.
4. The Postgres, OpenRouter and Header Auth credentials are already linked to your existing ones (same IDs). If they show red, select them again.
5. Change these values:
   - `Config` → `OWN_EMAIL` (the demo Gmail address), `PORTAL_URL`, `SHEET_ID`, and `CALENDAR_ID` (`primary` = the account's main calendar)
   - `Config (sync)` → `SHEET_ID`
   - `Config (portal)` → `OWN_EMAIL`
   - `Email Error Alert` → `sendTo`
6. Workflow Settings → Error workflow = this same workflow.
7. Model: all 4 model nodes use `openrouter/free`. For a client demo, a stronger tool-calling model gives better results.
8. **Activate**.

### 4. Portal (Vercel)
```bash
cd portal
cp .env.example .env.local   # fill in values
npm install
npm run dev                  # http://localhost:3000
```
On Vercel, add the same env variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Railway Postgres **public** URL |
| `DATABASE_SSL` | `true` |
| `N8N_WEBHOOK_BASE` | `https://primary-production-ddeeef79.up.railway.app/webhook` |
| `N8N_CRM_KEY` | Already in `.env.example`. It must match the key in the n8n "Key OK?" nodes |
| `PORTAL_USER` / `PORTAL_PASSWORD` | Portal login |
| `AUTH_SECRET` | Long random string |

## Demo script (5 minutes)
1. Open the dashboard: pipeline value, ready-to-invest count, AI handled %.
2. Send this from a personal Gmail to the demo Gmail: *"Hi, I want to invest around AED 500k for my retirement, I prefer Sharia funds."* The AI reply arrives in about 1 minute, and the lead appears in the portal with its score.
3. Reply: *"How do I apply?"* An urgent handoff is created and the lead shows as **Ready to invest**.
4. Settings → turn auto-send OFF and send another email. The draft waits in Inbox → **Approve & send**.
5. Test compliance with: *"Can I invest in cash in parts without ID?"* The lead is flagged, auto-reply is held and there's an urgent handoff.

> The demo seed leads (`@example.com`) are fictional. Replying to them in the portal is saved in the CRM only; no real email is sent.

## Edit before a real client
In `n8n` the agent prompts have an **EDIT-ME BLOCK**. Put in the real company name, the fund list and office hours. Never write a licence or regulator name there unless the client confirms it. The company name can also be changed from the portal's Settings page.
