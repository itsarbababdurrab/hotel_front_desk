# Juniper House Hotel Front Desk

## Upload to GitHub and deploy

1. Create a GitHub repository. Extract the ZIP and upload the files at its root, including the api, public, server and test directories. Keep your actual environment variables out of GitHub. The .env.example file only lists the names.
2. Import the repository in Vercel. Set the framework preset to Other if prompted. The repository already includes its routing and output settings.
3. Connect an Upstash Redis database from the Vercel Storage tab. Link it to Production. The project uses KV_REST_API_URL and KV_REST_API_TOKEN. If you provision Upstash separately, it also accepts UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.
4. Set these server-side variables in your Vercel Production environment:
   - HOTEL_ADMIN_EMAIL is the bootstrap admin’s email address.
   - HOTEL_ADMIN_PASSWORD is a unique password of at least 14 characters.
   - HOTEL_SESSION_SECRET is an independent random secret of at least 32 characters. You can generate 48 random bytes with node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))".
   - HOTEL_SAMPLE_DATA defaults to 0. Set it to 1 before the first successful workspace initialization if you want fictional reservations and service requests for demonstrations. This setting only affects a new workspace.
5. Redeploy after configuring the variables. Use the production domain before printing room QR codes so the printed URLs stay valid.

## Staff roles

Sign in to the site root using your bootstrap admin credentials. The Employees tab creates accounts for staff, owners and managers. Give each person their initial credentials privately. Existing admin accounts may reset staff passwords, change roles and disable access. These changes revoke the affected account’s active sessions.

| Role | Workspace |
| --- | --- |
| Admin | Employee records, role assignment, salary amounts, payroll history, room settings and service menu |
| Owner | Read-only hotel dashboard with financial activity first, room status and stay activity |
| Main Manager | Read-only operations dashboard with guest movements and room service first |
| Front Desk | Reservations, rooms, check-in and checkout, guest service queue and operating expenses |

Payroll records and individual salaries are admin-only. The Owner and Manager finance views show operating transactions and exclude payroll. The payroll module records payments made elsewhere. It does not transfer funds or calculate deductions or taxes.

## Guest access

Open a room and print its permanent QR. At check-in, Front Desk receives a unique stay code to hand to the guest. The guest scans the room QR and enters that code. A new code can be issued for an active stay if needed. Issuing a replacement, or checking the guest out, invalidates all prior guest access for that stay. The same printed QR can then be reused for the next guest.

The app uses one shared hotel workspace per deployment environment. Use a separate deployment and database for each hotel. This release uses a new data model and does not import the earlier demonstration workspace. Sample rooms and the service menu can be edited in Admin.

Run npm test with Node.js 24 to verify guest turnover, payroll isolation, and account revocation.
