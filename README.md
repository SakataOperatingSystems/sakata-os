# SAKATA OPERATING SYSTEMS

The multi-tenant operating systems platform from SAKATA TECHNOLOGIES. Product
scope is defined by the canonical portfolio in
[`docs/SAKATA-EXECUTION-STATE.md`](./docs/SAKATA-EXECUTION-STATE.md); catalogue
definitions are not evidence that a product is production-ready.

## Local development

Install dependencies and run the development server:

```bash
npm ci
npm run dev
```

The local development URL is `http://localhost:3000`. This is for development
only; it is not the public address for customers or phones.

## Phone installation

The app includes a web manifest and SAKATA light/dark brand icons. After it is
deployed to a public HTTPS address, open that address on a phone:

- **Android:** open it in Chrome and choose **Install app** or **Add to Home
  screen** from the browser menu.
- **iPhone/iPad:** open it in Safari, tap **Share**, then **Add to Home Screen**.

The installed app connects to the deployed service and requires an internet
connection. It does not cache authenticated pages or tenant data for offline
use. Vercel Preview is configured to use a separate Supabase Preview project;
Production remains separate and unchanged. The Preview URL is available after
the reviewed Preview branch deploys successfully. A Production release still
requires its own environment variables, authentication redirect URLs, and
database/migration review.

## Checks

```bash
npm test
npm run lint
npm run build
```
