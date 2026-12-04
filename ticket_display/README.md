# Ticket Display

An Airtable **Interface Extension** (custom block) that turns a Tickets table and a Messages table into a support inbox: a triage dashboard plus a per-ticket thread with replies, drafts and attachments.

## Features

- **Dashboard** with stat cards, sortable columns, and filters for status, priority, response state and assignee
- **Search** across ticket ID, headline, description, submitter, assignee, and the text of every message on the ticket
- **Response tracking**: the latest message decides whether a ticket "Needs Response" (inbound) or is "Waiting on Customer" (outbound), with days since
- **Ticket detail**: edit status, priority, issue type, assignee, description and notes inline
- **Message thread** with rich text bodies, AI summary/headline details, and attachment previews
- **Reply composer** with To/CC/BCC chips, quick-add from the thread, autosaving drafts, and file attachments (via a draft record)

Sending is done by an external automation (n8n): the block creates an Outbound Message record with no `Sent At`, and the automation sends the email and fills in `Sent At`.

## Airtable setup

The block reads these tables. Table IDs are hardcoded in `frontend/index.tsx` (`TicketingBlock`), so update them to match your base.

**Tickets**: `Ticket ID`, `Issue Description`, `Status` (New / Open / In Progress / Resolved / Closed), `Priority` (Low / Medium / High / Urgent), `Issue Type` (single select), `Submitted By`, `Date Submitted`, `Days Open`, `Assigned To`, `Notes`, `Attachments`

**Messages**: `Ticket` (link to Tickets), `Direction` (Inbound / Outbound), `From`, `To`, `CC`, `BCC`, `Subject`, `Message Body` (long text with **rich text formatting enabled**), `Sent At`, `Attachments`, `Draft` (checkbox), `Headline (Full Email)`, `Summary (Full Email)`

Optional fields (`BCC`, `Attachments`, `Draft`, `Notes`, `Assigned To`) switch features on when present.

**Your email automation must skip records where `Draft` is checked.**

## Getting it running

Prerequisites: Node.js 18+, npm, and access to the Airtable base.

```bash
git clone https://github.com/Abode-Energy/AirtableTicketingSystem.git
cd AirtableTicketingSystem/ticket_display
npm install
```

1. **Point it at your base.** In `frontend/index.tsx`, set the two table IDs in `TicketingBlock` (`base.getTableById(...)`).
2. **Run locally.**
   ```bash
   npm start
   ```
   This runs `block run` and serves a dev URL. In Airtable, open your interface, add or edit the custom extension element, and load the development version from that URL.
3. **Check the code.**
   ```bash
   npm run typecheck
   npm run lint
   ```
   Lint currently reports `no-explicit-any` errors because records are typed as `any`. They don't block a release.
4. **Release.**
   ```bash
   npx block release
   ```
   Run `npx block init` first if this is a new machine or a new extension. `.block/remote.json` holds the extension ID.

## Project layout

| Path | Purpose |
| --- | --- |
| `frontend/index.tsx` | The whole block: dashboard, ticket detail, message cards |
| `frontend/style.css` | Tailwind entry |
| `block.json` | Block manifest |
| `.block/remote.json` | Linked extension ID |

## Known gaps

- Reply `From` is hardcoded to `support@example.com` in `buildReplyFields`
- Send failures are not shown in the UI, and a stuck message stays "Queued"
- Customer replies on Resolved/Closed tickets don't raise "Needs Response"
- Reply composer is plain text and does not prefill recipients
- No SLA/overdue tracking, activity log, or pagination
