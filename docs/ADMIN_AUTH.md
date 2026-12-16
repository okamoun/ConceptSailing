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
4. **Deploy the new site code**, then sign in at `/admin` with that email to
   check that it works.
5. **Deploy the security rules** from the project folder:
   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules,storage --project <your-project-id>
   ```
   Do this **last**. Before step 3 the rules would lock everyone out, and
   before step 4 the old admin pages would stop working.
6. **Clean up the old login.**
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

## Known gaps (phase 2)

These public pages still read the database directly from the visitor's
browser, so the rules have to leave those reads open for now:

- the availability calendar, the booking form and the BlueOne page read the
  `availability` collection, which includes client names, emails and phones;
- the proposal page and the client space find their booking with a query;
- the review page finds a review by its token with a query.

The fix is to serve those pages through server routes, using the Firebase Admin
SDK with a service account. The browser then gets only what it needs, such as
dates without client details, and the rules can restrict these collections to
staff.

## Local development with emulators

```bash
npx firebase-tools emulators:start --only auth,firestore,storage --project demo-local
```

Then set these in `.env.development.local`:

```
NEXT_PUBLIC_FIREBASE_EMULATORS=true
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-local
NEXT_PUBLIC_FIREBASE_API_KEY=demo-key
```

Email sign-in links are printed in the emulator log, not sent.
