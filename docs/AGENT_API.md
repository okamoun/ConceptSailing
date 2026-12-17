# Agent API (for Claude or another assistant)

A small, token-protected API under `app/api/agent/**` so an assistant can read the
bookings in `availability`, change a booking's status and add comments, without
signing in to the admin and without holding the Firebase service-account key.

It is **off until you set a token**. With no token configured every route answers
`503` and does nothing.

## Set it up (once)

1. Make two secrets, each at least 32 characters:

   ```bash
   openssl rand -hex 32   # AGENT_API_READ_TOKEN
   openssl rand -hex 32   # AGENT_API_WRITE_TOKEN
   ```

2. In Vercel (*Settings → Environment Variables*, Production) add:

   | Variable                | Can do                                              |
   |-------------------------|-----------------------------------------------------|
   | `AGENT_API_READ_TOKEN`  | list bookings                                       |
   | `AGENT_API_WRITE_TOKEN` | list bookings, change a status, add comments        |

   Either one can be left out. Redeploy afterwards.
3. Give the tokens only to the assistant (for example in a file outside the repo).
   To revoke access, delete the variable and redeploy.

## What it can and cannot do

- **Can:** list bookings; set a booking's `status`; append a comment to its activity notes.
- **Cannot:** delete anything, change dates, prices or client details, touch
  reviews, staff or any other collection, or read emails, phones, documents or
  secret link tokens (they are left out of every response).
- Every status change adds an entry to the booking's activity notes
  ("Status changed from X to Y via the agent API"), written by
  `Claude (agent API)`, so it shows in the admin timeline.
- Changing a status to or from `web_request` or `canceled` changes what the public
  calendar shows as taken, exactly as it does when staff do it in the admin.

## Calls

All calls send `Authorization: Bearer <token>`.

```bash
# List (optional filters: from, to as YYYY-MM-DD; status comma-separated)
curl -H "Authorization: Bearer $AGENT_API_READ_TOKEN" \
  "https://<site>/api/agent/availability?from=2027-01-01&status=web_request,signed"

# Change a status (reason is optional)
curl -X PATCH -H "Authorization: Bearer $AGENT_API_WRITE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"signed","reason":"MYBA contract received"}' \
  "https://<site>/api/agent/availability/<bookingId>"

# Add a comment (up to 2000 characters)
curl -X POST -H "Authorization: Bearer $AGENT_API_WRITE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"text":"Checked against the signed contract."}' \
  "https://<site>/api/agent/availability/<bookingId>/notes"
```

Valid statuses: `web_request`, `broker_request`, `serious_request`,
`proposal_sent`, `confirmed`, `signed`, `canceled`, `owner_use`, `maintenance`.

Code: `lib/agentApi.ts` (token check, validation, what is exposed), tests in
`__tests__/agent-api*.test.ts`.
