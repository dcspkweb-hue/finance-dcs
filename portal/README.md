# Mutual Funds CRM Portal (Next.js)

Glass UI · one screen per page · data in Postgres (`fin` schema) · email and Google Meet through n8n webhooks.

## Pages
- **Dashboard**: pipeline value, ready to invest, hot leads, AI reply rate, funnel, fund interest, live activity
- **Investors**: list and filters, then a profile page with the Gmail conversation, AI draft approval, reply, and tabs for Profile, Manage, Timeline, Meet (book Google Meet) and Handoffs
- **Pipeline**: drag-and-drop kanban
- **Inbox**: needs approval, AI replied, all emails, archived
- **Handoffs**: conversations the AI passed to the team
- **Meetings**: Google Meet list with Join links and status
- **Settings**: AI auto-send, follow-ups, hot score and alert email (admin only), plus change my password
- **Users** (admin only): add users, set role (admin/agent), disable or enable, reset password

## Users and login
- Users are stored in Postgres in the `fin.users` table. Passwords are hashed with scrypt; plain text is never saved.
- **First visit**: if there are no users yet, the login page turns into **"Create admin account"**. The first account becomes admin. After that, admins add everyone else from the **Users** page.
- Admins cannot disable or demote themselves, so nobody gets locked out.

## Before deploying
1. In n8n, run **DB_Setup_Run_Once**. It creates every table, including `fin.users`.
   - If you ran it before the users feature existed, also run `database/03_users_upgrade.sql`.
2. Railway → Postgres → **Settings → Networking → enable TCP Proxy**, so that Vercel can reach the database.
3. Recommended: run `database/04_portal_db_user.sql` after changing its password. It creates a limited `crm_portal` user for Vercel.

## Run locally
```bash
npm install
cp .env.example .env.local   # fill DATABASE_URL and AUTH_SECRET
npm run dev                  # http://localhost:3000
```

## Deploy on Vercel
1. Push this folder to GitHub, then go to Vercel → **Add New Project** → import the repo. The framework is detected as Next.js.
2. Add these **Environment Variables**:

| Name | Value |
|---|---|
| `DATABASE_URL` | `postgresql://crm_portal:PASSWORD@<proxy-host>.proxy.rlwy.net:<port>/railway` |
| `DATABASE_SSL` | `true` |
| `N8N_WEBHOOK_BASE` | `https://primary-production-ddeeef79.up.railway.app/webhook` |
| `N8N_CRM_KEY` | Copy it from `.env.example`. It must match the n8n "Key OK?" nodes |
| `AUTH_SECRET` | A long random string, 32+ characters |

3. Deploy, open the site, and create the admin account.
4. Put the Vercel URL into n8n **Config → PORTAL_URL**, so that alert emails link to the portal.
