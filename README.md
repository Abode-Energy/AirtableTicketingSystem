# Airtable Ticketing System

An email-based IT helpdesk. Email sent to the IT mailbox becomes a ticket in Airtable. Staff work tickets and reply from Airtable, and n8n sends the replies from Outlook.

| Folder | What it is |
| --- | --- |
| [`ticket_display`](ticket_display) | The support inbox: dashboard, search, per-ticket message thread, replies, drafts and attachments |
| [`manager_overview`](manager_overview) | Read-only workload view by employee, for managers. Does not change records |
| [`n8n`](n8n) | Documentation for the n8n workflows that turn Outlook email into tickets and send replies |

## Contents

1. [How the system works together](#how-the-system-works-together)
2. [How a user submits a ticket](#how-a-user-submits-a-ticket)
3. [How staff work a ticket](#how-staff-work-a-ticket)
4. [When something goes wrong](#when-something-goes-wrong)
5. [Developer setup](#developer-setup)

## How the system works together

```
 Requester                Outlook                 n8n                    Airtable
 ─────────                ───────                 ───                    ────────
 emails it@  ──────────>  Inbox  ──────────>  Ticket Creation  ──────>  Tickets
                          Sent Items ───────>  (every minute)            Ticket Messages
                                                                              │
                                                                              ▼
                                                                  ticket_display block
                                                                  (staff read, triage, reply)
                                                                              │
                          Outlook  <────────  Send Outbound Reply  <──  Outbound row created
                          sends reply         (every minute)
                              │
                              ▼
                          Requester gets the reply in their inbox
```

- **Outlook** is where email arrives and leaves. It is the system of record for what was actually sent.
- **n8n** moves data between Outlook and Airtable on a one-minute poll. See [`n8n/README.md`](n8n/README.md) for each workflow.
- **Airtable** holds two tables: **Tickets** (one row per ticket) and **Ticket Messages** (one row per email, linked to a ticket).
- **`ticket_display`** is the staff front end on those tables. A reply written there becomes an Outbound row in Ticket Messages, which n8n then sends.
- **`manager_overview`** reads Tickets only, to show workload per person.

**Timing:** nothing is instant. A new email can take up to about a minute to become a ticket, and a reply can take up to about a minute to be sent.

## How a user submits a ticket

1. Send an email to **`it@abodeenergy.com`**. The address must be in **To or CC**. Anything sent only to BCC is ignored.
2. Put the problem in the subject and body. Attach screenshots or files if useful. Attachments over 5 MB are not copied into the ticket.
3. Within a minute or two a ticket is created with a generated ID like `TCK-20261204-113045`, status **Open**, priority **Low**.
4. IT replies in the same email thread. Reply to that thread rather than starting a new email. Replies in the thread are added to the same ticket.
5. If the reply doesn't arrive, or you need to add details, reply to the original thread or include the ticket ID in the subject. The ID is how follow-ups are matched back to the ticket.

**What does not create a ticket**

- Emails from `egress.com` (including Egress notifications)
- Subjects starting with "New Microsoft Sentinel Incident"
- Emails where `it@abodeenergy.com` is not in To or CC
- Outbound emails that don't match an existing ticket

## How staff work a ticket

1. Open the **Support Tickets** interface. Filter by **Needs Response** to see tickets where the customer wrote last.
2. Open a ticket. Set status, priority, issue type and assignee, and add notes.
3. To reply, fill in To (and CC/BCC if needed), subject and message, then **Send Reply**. This creates an Outbound row. n8n sends it within about a minute and fills in `Sent At`. Until then the message shows **Queued**.
4. To attach files to a reply, use **Attach files…**. This saves a draft (the `Draft` box is checked, so n8n skips it) and opens the record to upload. Send the reply from the block once files are attached.
5. Set the ticket to **Resolved** or **Closed** when done.

## When something goes wrong

Start by finding out where the break is. Follow the path: **Outlook, then n8n, then Airtable, then the block.**

### Quick triage

| Symptom | Most likely cause | Where to look |
| --- | --- | --- |
| Ticket never appeared | Filtered out by rule, workflow inactive, or OAuth expired | [Ticket did not land](#a-ticket-did-not-land) |
| Same issue has two tickets | A reply started a new Outlook conversation without the ticket ID | [Duplicates](#duplicates-and-inconsistencies) |
| Reply stuck on **Queued** | Send Outbound Reply failing or not running | [Reply stuck](#a-reply-is-stuck-on-queued) |
| Nothing is working at all | n8n down, or Outlook/Airtable connection expired | [Automation crashes](#automation-crashes) |
| Ticket or message missing in Airtable | Deleted or edited by mistake | [Lost in Airtable](#a-ticket-or-message-is-lost-in-airtable) |

### A ticket did not land

1. **Check the email against the rules.** Was `it@abodeenergy.com` in To or CC? Is the sender from `egress.com`? Does the subject start with "New Microsoft Sentinel Incident"? If yes, no ticket is expected.
2. **Confirm the email reached the Outlook inbox.** If it isn't there, it's a mail delivery problem, not a ticketing one.
3. **Check Ticket Messages for it.** Search by subject or Message ID. If a row exists but is linked to another ticket, it matched an earlier conversation (see duplicates below). If a row exists with no ticket, it was logged but didn't qualify to create one.
4. **Check n8n.** Confirm **Ticket Creation** is active and open its recent executions for errors on that email.
5. **Re-run it.** Forward the email to `it@` again. The Message ID check prevents a duplicate message, so re-processing a message that already landed is safe. As a last resort, create the ticket by hand in Airtable and add the message to Ticket Messages.

### Duplicates and inconsistencies

How duplicates are prevented: each email's Message ID is checked against Ticket Messages and skipped if present. Replies are matched to a ticket by (1) the ticket ID in the subject, (2) the Outlook Conversation ID, then (3) the `In-Reply-To` and `References` headers.

A duplicate **ticket** usually means a customer started a fresh email instead of replying, with no ticket ID in the subject. To fix it:

1. Pick the ticket to keep.
2. In Ticket Messages, change the **Ticket** link on the other ticket's messages to point at the kept ticket.
3. Set the extra ticket to **Closed** and add a note saying it was merged into the kept one. Don't delete it unless you have to, so there is a trail.

Other inconsistencies:

- **Submitted By, Issue Description or Date Submitted look wrong.** For a new ticket these are rewritten from the earliest inbound email in the thread. If no inbound email existed, they come from the email that opened the ticket. Edit them by hand if needed.
- **Full Message Thread is empty or stale.** The Compile Ticket Thread workflow is not published, so this field is not being updated. The `ticket_display` thread view does not depend on it.
- **Status says Waiting on Customer but they replied.** The response state comes from the latest message by `Sent At`, or by created time for queued messages. Check that the customer's reply was logged in Ticket Messages as **Inbound**.
- **A customer reply on a Resolved or Closed ticket isn't flagged.** These tickets are excluded from Needs Response. Reopen the ticket by hand when you see a late reply.

### A reply is stuck on Queued

A message shows Queued when it is Outbound and has no `Sent At`.

1. Check the row in Ticket Messages. To and Ticket must be filled in, **Draft must be unchecked**, and **Message ID must be empty**. A checked Draft box is the most common reason.
2. Check that **Send Outbound Reply** is active in n8n and look at its latest execution.
3. If the run says "Could not send …", the draft was deleted and the message will retry the next minute. The run stops at the failed message, so everything behind it also waits. Fix the cause (bad recipient address, oversized attachment, expired Outlook connection) or remove the broken message so the rest can go.
4. If the email was in fact sent but the row is still Queued, `Message ID` and `Sent At` weren't written back. Fill them in by hand or the message may be sent a second time.

### Automation crashes

1. Open n8n and check whether the instance is up and the workflows are **active**. A crash or restart can leave them deactivated.
2. Check **Executions** for errors. Authentication errors mean an OAuth2 credential (Airtable or Microsoft Outlook) has expired or been revoked. Reconnect it in n8n's credentials.
3. After recovery, polling resumes by itself. Emails that arrived during the outage are in the Outlook inbox. If the trigger doesn't pick up the gap, forward them to `it@` again, since duplicates are skipped by Message ID.
4. Check for gaps afterward: compare the inbox and Sent Items for the outage window against Ticket Messages.

### A ticket or message is lost in Airtable

1. Check the Tickets and Ticket Messages **grid views** for filters hiding the row, then search by ticket ID.
2. If the row was deleted, use the table's **Undo/Restore** from the record's activity, or restore from a **base snapshot**.
3. If it cannot be restored, the email still exists in Outlook. Forward it to `it@` again and Ticket Creation will rebuild the ticket and its earlier messages from the conversation.
4. Don't delete rows in bulk to clean up. Outbound rows with an empty Message ID will be sent.

### Placeholders to fill in

- **Escalation contact:** _TBD_
- **n8n instance URL and owner:** _TBD_
- **Airtable snapshots enabled and how often:** _TBD_
- **Alerts or monitoring on n8n failures:** _TBD_

## Developer setup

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
