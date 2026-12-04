# Manager Overview Extension

A standalone Airtable Interface Extension for reviewing support workload by employee.

## Expected Tickets fields

- `Status`
- `Priority`
- `Days Open`
- `Ticket ID`
- `Issue Description`
- `Assigned To` as an Airtable collaborator field

## Use

Open this `manager_overview` folder as its own extension project and install it separately from `ticket_display`. It reads the Tickets table ID configured in `frontend/index.tsx` and does not change ticket records. Select an employee row to review their workload and assigned tickets.
