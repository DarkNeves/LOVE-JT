# Love JT PWA

Standalone React/TypeScript PWA for the current Love JT product. Authentication, sessions and Realtime use Supabase alongside the existing Node/Express API and Cloudinary media architecture.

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
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: public Supabase project values used for Auth and Realtime.

Optional but needed for the corresponding integrations:

- `VITE_CLOUDINARY_CLOUD_NAME`: existing public Cloudinary cloud name.
- `VITE_CLOUDINARY_API_KEY`: public API key used with the backend’s current `/cloudinary-sign` flow.
- `VITE_CLOUDINARY_UPLOAD_PRESET`: optional unsigned preset; when present, browser uploads use it instead of the signed flow.

Never add Supabase service-role keys, Cloudinary API secrets, or any backend secret to `VITE_*` variables.

## Backend dependency

The PWA sends the current Supabase access token as `Authorization: Bearer …`. Supabase Auth UUIDs are used unchanged as string user IDs in the existing API fields and `public.users.user_id`.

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

After deployment over HTTPS, supported browsers can install Love JT from their browser menu. The official source icon and logo in this checkout are Git LFS pointer stubs, not image binaries. Hydrate `frontend/src/assets/images/love-jt-icon.png`, then export the three files listed in `public/icons/README.md` before validating installability.
