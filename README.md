# Airtable Ticketing System

Two Airtable Interface Extensions that work off the same Tickets and Messages tables. Each folder is its own extension project with its own `package.json`, so install and release them separately.

| Folder | What it is |
| --- | --- |
| [`ticket_display`](ticket_display) | The support inbox: dashboard, search, per-ticket message thread, replies, drafts and attachments |
| [`manager_overview`](manager_overview) | Read-only workload view by employee, for managers. Does not change records |
| [`n8n`](n8n) | Documentation for the n8n workflows that turn Outlook email into tickets and send replies |

## Getting either one running

Prerequisites: Node.js 18+, npm, and access to the Airtable base.

```bash
git clone https://github.com/Abode-Energy/AirtableTicketingSystem.git
cd AirtableTicketingSystem/<ticket_display or manager_overview>
npm install
```

1. **Point it at your base.** Each extension hardcodes table IDs in `frontend/index.tsx`. Update them to match your base.
2. **Run locally.** `npm start` serves a dev URL. In your Airtable interface, add the custom extension element and load the development version from that URL.
3. **Check the code.** `npm run typecheck` (and `npm run lint` in `ticket_display`).
4. **Release.** `npx block release`. Run `npx block init` first on a new machine or for a new extension. The extension ID lives in each folder's `.block/remote.json`.

Each folder's README lists the Airtable fields it expects.
