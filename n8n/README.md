# n8n Workflows: IT Support Ticket System

## Overview

These workflows run an email-based IT helpdesk. Email in Outlook becomes tickets in the Airtable base **IT Support Ticket System**. Staff write replies in Airtable and n8n sends them from Outlook. The `ticket_display` extension is the front end for the same tables.

**Airtable tables**

- **Tickets**: one row per ticket (Ticket ID, Conversation ID, Issue Description, Submitted By, Status, Priority, Date Submitted, Full Message Thread)
- **Ticket Messages**: one row per email, linked to a ticket (Message ID, Ticket, From, To, CC, Subject, Message Body, Full Email, Direction, Sent At, Attachments, Draft)

**Accounts used:** Airtable (OAuth2) and Microsoft Outlook (OAuth2)

| Workflow | Status | Trigger | Purpose |
| --- | --- | --- | --- |
| Ticket Creation | Published | Outlook inbox, Outlook Sent Items, test form | Logs emails and creates or updates tickets |
| Send Outbound Reply | Not published | Every minute | Sends replies written in Airtable |
| Compile Ticket Thread | Not published | New Ticket Messages row | Builds a readable thread on the ticket |
| TEMP: Ticket backfill runner | Not published | Manual | Wipes the tables and rebuilds them from the last 7 days of email |
| TEMP: Ticket backfill processor | Not published | Called by the runner | Processes one email at a time for the backfill |

## How the workflows fit together

```
Outlook inbox / Sent Items ──> Ticket Creation ──> Tickets + Ticket Messages
                                                          │
Staff add an Outbound row in Airtable ──> Send Outbound Reply ──> Outlook (sent)
                                                          │
New Ticket Messages row ──> Compile Ticket Thread ──> Tickets.Full Message Thread
```

## 1. Ticket Creation

Turns new support emails into tickets, adds follow-up emails to existing tickets, and copies email attachments into Airtable.

### Triggers

- **New support email:** checks the Outlook inbox every minute.
- **New sent email:** checks Outlook Sent Items every minute, so staff replies sent straight from Outlook are logged too.
- **On form submission:** a test form ("Mock Email → Ticket") that simulates an incoming email.

### Steps

1. **Clean up the email.** Emails from `notifications@us1.defend.egress.com` are dropped, but only on the inbox path. Each email is turned into standard fields: sender, To, Cc, subject, body converted from HTML to Markdown, Conversation ID and message IDs. If the subject contains a ticket ID like `TCK-yyyyMMdd-HHmmss`, it is picked up. Sent items are marked Outbound.
2. **Get reply links.** A call to Microsoft Graph reads the email's `In-Reply-To` and `References` headers. This lets the workflow match replies that started a new Outlook conversation.
3. **Skip duplicates.** Emails whose message ID is already in Ticket Messages are skipped.
4. **Find the ticket.** It tries three matches, in this order:
   1. The ticket ID in the subject
   2. The Outlook Conversation ID
   3. The reply headers matching an email that's already logged

   If a ticket already exists, the email is added to Ticket Messages and linked to it.
5. **Create a ticket if none exists.** It opens one only when all of these hold:
   - the email is Inbound,
   - `it@abodeenergy.com` is in To or Cc (form entries skip this check),
   - the sender isn't from `egress.com`, and
   - the subject doesn't start with "New Microsoft Sentinel Incident".

   New tickets get Status = Open, Priority = Low and a generated ticket ID. Outbound emails that don't match a ticket are dropped.
6. **Load the earlier thread (new tickets only).** It finds every related Outlook conversation and logs the earlier non-draft messages on the new ticket. If an earlier Inbound email exists, the ticket's Submitted By, Issue Description and Date Submitted are rewritten to match that first email.
7. **Handle the email itself (real emails only, not form entries).** It marks the email as read and uploads file attachments of 5 MB or less to the message's Attachments field.

### Notes

- Inbound and outbound are told apart by which Outlook folder the email is in. The Sent Items folder ID is written into the workflow.
- Text over 99,000 characters is cut to fit Airtable's limit.
- The form's Attachments field isn't used.

## 2. Send Outbound Reply

Sends replies that staff write as Outbound rows in Ticket Messages. This is what the `ticket_display` Send Reply button feeds.

**Trigger:** runs every minute.

### Steps

1. **Find messages to send.** These are Ticket Messages rows where Direction = Outbound, Draft is unchecked, Message ID is empty, and To and Ticket are filled in.
2. **Handle messages one at a time.** For each one:
   - It gets the linked ticket and finds the newest non-draft Outlook email in the ticket's conversation.
   - If the thread exists, it creates an in-thread reply through Graph `createReply`, using the message body and the To/CC from Airtable. If not, it creates a new draft email using the Airtable subject.
   - It downloads any Airtable Attachments and attaches them to the draft.
   - It sends the draft and writes back Message ID (the draft ID) and Sent At.
3. **On failure.** If something fails while attaching or sending, the draft is deleted and the run stops with "Could not send …". The message stays queued and is tried again the next minute. Any messages after it wait for the next run too.

### How to use it

In Ticket Messages, add a row linked to the ticket. Set Direction = Outbound, fill in To and Message Body, and add CC or attachments if needed. Keep **Draft** checked until it's ready to send.

## 3. Compile Ticket Thread

Each time a message is added, it rebuilds the ticket's Full Message Thread field as one readable conversation (oldest first, with direction, date, from/to and subject).

**Trigger:** checks for new Ticket Messages rows every minute, based on the CreatedAt field.

### Steps

1. Get the linked ticket.
2. Get all of that ticket's messages, sorted by CreatedAt.
3. Format them into one text block with dividers.
4. Write it to Tickets.Full Message Thread.

**Status:** not published, and it probably needs its field names updated first.

## 4. TEMP: Ticket backfill runner

A one-off rebuild of the ticket system from recent email.

**Trigger:** manual only.

### Steps

1. Delete every row in Ticket Messages, then every row in Tickets.
2. Get the last 7 days of email from the inbox and Sent Items.
3. Sort them oldest first and send them one at a time to the backfill processor, waiting for each to finish.

> **Warning:** this deletes all ticket data. Only run it if you mean to rebuild from scratch.

## 5. TEMP: Ticket backfill processor

The same processing as Ticket Creation, run on one email at a time from the runner. It differs in three ways:

- It doesn't mark emails as read.
- It uses the runner's `backfillDirection` tag to decide whether an email is Inbound or Outbound.
- It slows down attachment uploads (one every 400 ms) to stay within Airtable's rate limits.

## Notes for the ticket_display extension

- The block creates Outbound rows with **no Sent At and no Message ID**. Send Outbound Reply picks those up, so a reply only goes out once its `Draft` checkbox is unchecked.
- A reply that fails to send stays "Queued" in the block and is retried every minute.
