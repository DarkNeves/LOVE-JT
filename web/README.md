# Love JT PWA

Standalone React/TypeScript PWA for the current Love JT product. It keeps the existing Clerk accounts, Node/Express API, Supabase data, rooms, memories, events, shared note, and Cloudinary media architecture.

## Local setup

1. Install dependencies from this directory:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and add the public environment values.

3. Start development:

   ```bash
   npm run dev
   ```

4. Create a production build:

   ```bash
   npm run build
   ```

## Environment variables

Required:

- `VITE_API_BASE_URL`: complete backend origin, including `http://` or `https://`.
- `VITE_CLERK_PUBLISHABLE_KEY`: Clerk publishable key for the existing Love JT instance.

Optional but needed for the corresponding integrations:

- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: existing public Supabase values for Realtime refreshes. HTTP/manual refresh remains available without them.
- `VITE_CLOUDINARY_CLOUD_NAME`: existing public Cloudinary cloud name.
- `VITE_CLOUDINARY_API_KEY`: public API key used with the backend’s current `/cloudinary-sign` flow.
- `VITE_CLOUDINARY_UPLOAD_PRESET`: optional unsigned preset; when present, browser uploads use it instead of the signed flow.

Never add Supabase service-role keys, Clerk secret keys, Cloudinary API secrets, or any backend secret to `VITE_*` variables.

## Backend dependency

The PWA calls the existing backend and sends the default Clerk session token as `Authorization: Bearer …`. The current API also requires the Clerk user ID in its existing URL, query, or body fields for membership checks.

The backend CORS allowlist must include the PWA origin. For production, prefer serving both through an approved same-origin proxy or adding the deployed PWA origin to the backend’s `LOCAL_URL`/`PUBLIC_URL` configuration.

Client-side routes require the host to rewrite unknown paths to `index.html`. A common `_redirects` fallback is included in `public/`; configure the equivalent SPA fallback if the chosen host does not support that file.

Mapped APIs:

- Users: `POST /users`, `GET/PUT/PATCH /users/:userId`
- Rooms: `POST /rooms`, `GET /rooms/:userId`, `PUT/PATCH/DELETE /rooms/:roomId`, `PATCH /rooms/:roomId/relationship-date`
- Memories: `GET/POST /posts`
- Shared note: `GET/PUT /notes/:roomId`
- Agenda: `GET /calendar/events`, `POST /calendar`
- Media: `GET /cloudinary-sign`, followed by a browser-native Cloudinary upload

The current calendar API has no notes, edit, delete, or past-event endpoints, so the PWA does not pretend those mutations exist.

## PWA behavior

`vite-plugin-pwa` generates the manifest and service worker. The application shell and static assets receive reasonable caching; private Cloudinary memories and avatars are deliberately excluded from persistent runtime caching. Data mutations are never queued for offline replay. Offline users see a connection message instead of a blank page.

After deployment over HTTPS, supported browsers can install Love JT from their browser menu. The official source icon and logo in this checkout are Git LFS pointer stubs, not image binaries. Hydrate `frontend/src/assets/images/love-jt-icon.png`, then export the three files listed in `public/icons/README.md` before validating installability. No obsolete 0-KM asset has been used as a fallback.
