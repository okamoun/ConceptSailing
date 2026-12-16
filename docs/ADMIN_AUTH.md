# Admin sign-in and access control

The admin area (`/admin`) uses **Firebase Authentication**. Staff sign in with
**Google** or with a **one-time link sent by email**. Nobody has an admin
password, and none is stored in the code or the database.

Access is decided by a record in Firestore at `staff/{email}` (email in lower
case). **The database rules check every admin read and write**
(`firestore.rules`, `storage.rules`), so hiding a menu item is not the only
protection.

| Field          | Meaning                                                        |
|----------------|----------------------------------------------------------------|
| `email`        | The person's sign-in email, lower case                         |
| `name`         | Optional display name (shown in the admin bar and on notes)   |
| `pages`        | Admin pages they may open, e.g. `["/admin", "/admin/proposals"]` |
| `isSuperAdmin` | `true` = every page, and can manage staff on the Users page    |
| `active`       | `false` suspends access without deleting the record            |

Staff can only sign in once their email is verified. Google accounts and email
links are always verified.

**Public pages do not read bookings or reviews from the browser.** The
`availability` (bookings, with client names, emails and phones) and `reviews`
collections are readable by staff only. The calendar, booking form, proposal
page, client space and review pages call API routes under `app/api/` instead.
Those routes run on the server with the **Firebase Admin SDK** and a service
account, and send back only what each page shows (for example, the calendar
gets the taken dates and nothing else). The service account needs to be set up
once, see step 4 below.

## One-time setup (Firebase console)

1. **Turn on the sign-in methods.** Go to *Authentication → Sign-in method* and
   enable **Google** and **Email/Password**. Under Email/Password, also turn on
   **Email link (passwordless sign-in)**.
2. **Allow your domains.** Go to *Authentication → Settings → Authorized
   domains* and add the live domain(s) and any Vercel preview domain you use.
   `localhost` is there by default.
3. **Create the first super admin by hand.** In *Firestore Database*, add a
   document to the `staff` collection:
   - Document ID: your email in lower case, e.g. `owner@example.com`
   - Fields: `email` (string, same value), `isSuperAdmin` (boolean, `true`),
     `pages` (array, can be empty)
4. **Give the website a service account.** The public API routes need it to
   read bookings and reviews on the server.
   - In the Firebase console, open *Project settings → Service accounts* and
     click **Generate new private key**. A JSON file downloads. Treat it like a
     password: do not commit it or send it by email.
   - In Vercel, open the project's *Settings → Environment Variables* and add
     `FIREBASE_SERVICE_ACCOUNT_KEY` for Production (and Preview if you use
     preview deployments). Paste the whole JSON file as the value. Base64 of the
     file also works, if your tools mangle multi-line values.
   - For local development, put the same variable in `.env.local`, or use the
     emulators (below), which need no key.
   - Delete the downloaded file once it is saved in Vercel.
5. **Deploy the new site code**, then check it:
   - sign in at `/admin` with the email from step 3;
   - open `/availability` and check that taken dates show;
   - open a proposal link and a client-space link you have sent before.
   If the calendar is empty or a link says "not found", the service-account
   variable is missing or wrong: check the Vercel function logs.
6. **Deploy the security rules** from the project folder:
   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules,storage --project <your-project-id>
   ```
   Do this **last**. Before step 3 the rules would lock everyone out, and
   before step 5 the public pages and old admin pages would stop working.
7. **Clean up the old login.**
   - Delete the `NEXT_PUBLIC_ADMIN_USER` and `NEXT_PUBLIC_ADMIN_SECRET`
     variables from Vercel. The code no longer reads them, but their values
     are still in old builds, so treat that password as exposed. If you reused
     it anywhere else, change it there.
   - Delete the old `admin_users` collection in Firestore. It holds plain-text
     passwords. The new rules already block all access to it.

## Giving someone access

Sign in as a super admin, open **Users → Add Person**, enter their email and
tick the pages they need. They can then sign in from `/admin` or the **Login**
link in the site menu. To remove access, tick **Suspend access** or remove the
person.

## What the public can still reach

- **Client space.** The preparation data at `clientPreparations/{token}` (crew,
  travel, preferences, notes) and the passport scans in Storage under
  `clientPreparations/{token}/passport/` are read and written from the browser.
  The rules allow this only for someone who knows the token, which is part of
  the path, and nobody can list them. The client space saves often (autosave on
  every step), so moving those writes to server routes is a larger job. The
  booking behind the link comes from `/api/client-space/[token]/charter`.
- **Links are the only credential.** Anyone holding a proposal, client-space or
  review link can use it, so only send them to the client. The tokens are long
  random values that cannot be guessed or listed.
- **Forms.** The contact form writes to `contacts`, and the review form creates
  pending reviews, straight from the browser (create only). Booking requests go
  through `/api/booking-request`, which checks the fields. None of these have
  rate limiting or a CAPTCHA.
- **Site content.** `photo_meta` and `theme_metadata` are public to read, by
  design.

## Local development with emulators

```bash
npx firebase-tools emulators:start --only auth,firestore,storage --project demo-local
```

Then set these in `.env.development.local` (the API routes then use the
Firestore emulator too, without a service-account key):

```
NEXT_PUBLIC_FIREBASE_EMULATORS=true
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-local
NEXT_PUBLIC_FIREBASE_API_KEY=demo-key
```

Email sign-in links are printed in the emulator log, not sent.
