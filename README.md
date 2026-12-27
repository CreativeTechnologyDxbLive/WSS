# WSS 2026 control room

Split React/Vite frontend and Node/Express backend for the World Sports Summit display system.

## Run locally

1. Copy `backend/.env.example` to `backend/.env` and add the MongoDB Atlas URI and JWT secret.
2. Install dependencies with `npm.cmd install`, `npm.cmd install --prefix frontend`, and `npm.cmd install --prefix backend`.
3. Run both apps with `npm.cmd run dev`.

The frontend runs on `http://localhost:5173`; the API runs on `http://localhost:5000`.

## Included

- WSS-branded admin control room with agenda, announcements, screen fleet, and speakers views.
- 19:6 landscape and 9:16 portrait display preview with English/Arabic switching and RTL styling.
- MongoDB/Mongoose models for sessions, announcements, and speakers, with indexes for schedule queries.
- Announcement publish, schedule, stop, active-on-connect, expiration, and Socket.IO broadcast flows.
- Persistent local asset copies for the WSS logo, Archivo, DIN Next Arabic, and venue background.

The dashboard preview currently uses representative display content so the interface is reviewable before MongoDB content is connected. Production agenda and announcement records should be created through the API/admin forms and stored in `wss2026`.
