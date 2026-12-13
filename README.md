# BuzzChat

> **Feel the buzz, join the chat.**

BuzzChat is a modern, real-time messaging and social communication web app combining **WhatsApp-style chats, calls & statuses**, **Instagram-style privacy & themes**, and an **X-style short text feed (Buzz)**—built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **WebRTC**, and **Supabase** (Authentication, PostgreSQL with Row Level Security, Realtime, and Storage).

---

## Features

### Real-Time Messaging
- **Direct & Group Chats** — Start 1-on-1 conversations or create multi-member group spaces with atomic SQL RPCs.
- **3-State Message Ticks** — Single tick (sent), double tick (delivered), and double blue tick (read), respecting read-receipt privacy preferences.
- **WhatsApp-Style Thread Navigation** — Opens directly at the latest messages or an inline **`N New Messages`** divider before unread incoming messages.
- **Rich Message Interactions** — Swipe-to-reply (touch gesture) or reply button, edit sent messages, clickable blue URLs, single emoji reaction per user per message, and in-chat message search with jump-to-message.
- **Flexible Message Deletion** — Choose **Delete for me** or **Delete for everyone** (with a Privacy toggle to show `"This message was deleted"` or remove silently).
- **Live Presence & Accurate Last Seen** — Real-time online indicators, tab-visibility tracking, live heartbeat, instant offline `last_seen_at` sync, and typing indicators.

### 10-Action Chat Organization & Privacy Controls
Every conversation includes a full WhatsApp-style context menu:
- **Pin chat** & **Mute alerts**
- **Add to Favourites** — Star key chats and filter them from the **Favourites** pill.
- **Custom Chat Lists** — Create lists (`Work`, `Family`, `Friends`, etc.) and filter chats via top pill buttons.
- **Archive** — Always-accessible **Archived** row at the top of Chats.
- **Lock Chat (PIN Protected)** — Protect private threads with a SHA-256 hashed 4–6 digit PIN; locked threads move into a dedicated **Locked chats** section, stay hidden from search, and mask notification previews.
- **Info**, **Clear chat** (for you only), **Block / Unblock** (enforced across messaging, calls, statuses, and Buzz posts in Postgres RLS, with a Blocked Contacts manager in Settings), and **Delete chat** (deletes direct chats for you only while keeping the other person’s history intact).

### Voice, Video & Multi-Party Group Calls
- **Peer-to-Peer WebRTC Calling (DTLS-SRTP)** — Direct voice & video calls plus **Group Audio & Video Calls** using a multi-party WebRTC mesh over Supabase Realtime Broadcast.
- **Add People Mid-Call** — Invite additional contacts into any active 1-on-1 or group call, automatically expanding into a responsive multi-participant video or voice grid.
- **Mobile-Ready Camera Controls** — Mute, toggle video, and front/back camera flipping (with Android Camera2 HAL-safe track switching).
- **Unified Calls Tab** — Single-page call log (all & missed calls together) with live search, **Add** quick-call picker, **Schedule Call** (with optional chat invite messages), **Favourites**, **Edit** mode (select & delete individual logs or clear all), and a **Call Info (`i`)** modal alongside Audio/Video callback buttons.
- **Inline Call Cards** — Completed, missed, and declined calls appear neatly inside chat threads.

### Unified Buzz Tab (24h Status + X-Style Feed)
- **24-Hour Statuses** — Horizontal story strip at the top of Buzz with a smooth sliding **Camera** & **Write** menu on **My Status**, customizable text status colors, photo statuses, live viewer counts/lists, and direct reply-to-DM.
- **X-Style Text Buzz Feed** — 280-character text composer with live circular character counter, clickable `#hashtags`, `@mentions`, and links; `For You`, `Connections`, and `My Buzzes` filters; **Like**, **Repost**, inline **Reply threads**, and **Send to Chat**.
- **4 Database-Enforced Buzz Audiences** — Choose per post between **Public · Everyone**, **Connections only**, **Favourites**, or a **Controlled list** (pick one of your custom lists or hand-pick exact people).

### In-Chat Camera, Media & File Sharing
- **In-Chat Camera Modal** — Tap to snap a photo or hold to record a video (Snapchat-style), with front/back camera flip.
- **Automatic Image Optimization** — Client-side image downsizing before upload, compact thumbnails, inline video playback, full-screen lightbox viewer, and document downloads up to **15 MB** via private signed URLs.

### Privacy-First Discovery, QR Codes & Account Privacy
- **Public & Private Accounts** — Public by default for instant messaging; switch to **Private** in Settings to require Instagram-style Message Requests (1 intro text message before accept), hide bio/email/online status/24h statuses from non-connections, and auto-accept pending incoming requests if switched back to Public.
- **Smart Directory Search** — Exact `@username` search plus opt-in `Allow search by name` toggle.
- **QR Code Share & Live Scanner** — Built-in zero-dependency QR generator (`ShareHandleModal`) and live camera + gallery **QR Code Scanner** (`QrScannerModal` using native `BarcodeDetector` with automatic `jsQR` fallback).
- **Flexible Authentication** — Sign in using either **email** or **@username**.

### Custom Theme Studio & 7-Section Settings
- **Appearance & Custom Theme Studio** — `Light`, `Dark`, `System`, and **`Custom`** themes with 8 curated Instagram/WhatsApp-inspired presets, chat wallpaper patterns, custom wallpaper photo uploads with dimness slider, 11 per-element color pickers, automatic contrast warnings, and an animated theme-aware BuzzChat logo.
- **Auth-Aware Theme Separation** — Custom themes save to your Supabase account and load when signed in, while signed-out Login/Register screens cleanly fall back to default BuzzChat Light/Dark.
- **Organized 7-Section Settings** — Drill-down menu for **Account** (info, change password, JSON data export), **Privacy** (Public/Private account, visibility, read receipts, search, deleted notice, Chat Lock PIN, Blocked contacts), **Chats** (Enter to send, Small/Default/Large chat text size, wallpaper & archive shortcuts), **Appearance**, **Notifications** (desktop alerts, chime preview, test alert), **Help and Feedback** (FAQs & feedback form), and **Invite a Friend** (link, native share, QR, Email, WhatsApp).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, React Router v7 |
| Styling & Icons | Tailwind CSS v4, Lucide React, Motion |
| Real-Time Calls | WebRTC (DTLS-SRTP P2P & Multi-Party Mesh) |
| Backend & Database | Supabase (PostgreSQL, Auth, Realtime, Storage, RLS) |
| Deployment | Vercel (SPA routing configured via `vercel.json`) |

---

## Project Structure

```text
BuzzChat/
├── public/                     # Static assets & theme-matched SVG favicon
├── supabase/
│   └── schema.sql              # Complete idempotent schema (17 tables, RLS, RPCs, triggers, Realtime & Storage)
├── src/
│   ├── components/
│   │   ├── auth/               # ProtectedRoute, SupabaseSetupView
│   │   ├── chat/               # ConversationPanel, MessageBubble, MessageComposer, InfoDrawer
│   │   ├── modals/             # CallModal, CameraCaptureModal, ChatListsModal, ChatLockPinModal,
│   │   │                       # MediaLightbox, NewChatModal, NewGroupModal, QrScannerModal,
│   │   │                       # ShareHandleModal, StatusViewerModal
│   │   ├── ui/                 # Avatar, BuzzChatLogo, ConfirmDialog, EmptyState, ErrorBoundary
│   │   └── workspace/          # NavigationRail, ConversationListPane, BuzzPane, CallsPane,
│   │                           # SearchPane, ProfilePane, SettingsPane, CustomThemeEditor
│   ├── contexts/               # AuthContext, ThemeContext, ToastContext
│   ├── hooks/                  # useWebRTCCall (1-on-1 & multi-party mesh calling)
│   ├── lib/                    # Supabase client initialization
│   ├── pages/                  # LoginPage, RegisterPage, WorkspacePage
│   ├── services/               # auth, buzz, chatControl, contact, conversation, message,
│   │                           # settings, status, storage services
│   ├── types/                  # TypeScript domain models
│   └── utils/                  # callHelpers, conversationHelpers, formatters, qrCode, themePresets
├── .env.example                # Environment variable template
├── vercel.json                 # Vercel SPA fallback rewrite rules
└── vite.config.ts              # Vite + React + Tailwind CSS v4 configuration
```

---

## Getting Started

### Prerequisites
- **Node.js** 18+ (or **Bun**)
- A free [Supabase](https://supabase.com/) project

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/shelby-io1/BuzzChat.git
cd BuzzChat
npm install
```

### 2. Configure Environment Variables

Create a `.env.local` file in the project root (based on `.env.example`):

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-anon-key
```

> **Note:** Only use your public `anon` key on the frontend—never expose your Supabase `service_role` key in client-side code. If environment variables are missing, BuzzChat automatically displays an interactive setup screen.

### 3. Apply the Supabase Database Schema

1. Open your Supabase dashboard and navigate to **SQL Editor → New query**.
2. Paste and run the full script from [`supabase/schema.sql`](./supabase/schema.sql).

This single idempotent migration provisions:
- **17 Tables:** `profiles`, `user_settings`, `contacts`, `conversations`, `conversation_members`, `messages`, `message_receipts`, `message_reactions`, `attachments`, `message_deletions`, `user_statuses`, `status_views`, `buzz_posts`, `buzz_likes`, `chat_lists`, `chat_list_items`, and `user_blocks`
- **Indexes:** Trigram (`pg_trgm`) indexes for fast username, display name, and message search, plus feed and audience indexes
- **Triggers & RPCs:** Auto profile/settings creation, account privacy sync + Private→Public request auto-accept, username login resolver (`resolve_login_email`), privacy-aware directory search (`search_directory_users`), message request accept/decline/guards, silent delete preview re-sync, delivery receipt batching (`mark_pending_messages_delivered`), block enforcement (`is_blocked_between`), and Buzz audience visibility (`can_view_buzz_post`)
- **Row Level Security (RLS):** Strict owner-, member-, and audience-scoped policies across all 17 tables
- **Realtime Publication:** Live replication for messages, receipts, reactions, conversations, members, profiles, statuses, and status views
- **Storage Buckets:** Public `avatars` bucket and private `chat-attachments` bucket with conversation-member access policies

### 4. Configure Auth Redirect URLs

In Supabase under **Authentication → URL Configuration**, add your app URL and `/login` (e.g. `http://localhost:3000` and `http://localhost:3000/login`) to **Redirect URLs**.

### 5. Run the Development Server

```bash
npm run dev
```

The app starts on `http://localhost:3000`.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npm run clean` | Remove build artifacts (`dist/`) |

---

## Security Notes

- **Voice & Video Calls** use direct peer-to-peer WebRTC (**DTLS-SRTP** encrypted media streams).
- **Messages & Attachments** are encrypted in transit (HTTPS/WSS), encrypted at rest on Supabase, and strictly isolated per user/member via **PostgreSQL Row Level Security (RLS)** (messages are not client-side E2EE).
- **Chat Lock PINs** are hashed with **SHA-256** before being stored in `user_settings`.

---

## Deployment (Vercel)

BuzzChat includes a [`vercel.json`](./vercel.json) rewrite rule so client-side routes (`/login`, `/register`, `/app`, `/app/buzz`, `/app/calls`, `/app/search`, `/app/profile`, `/app/chat/:id`, etc.) work seamlessly on refresh:

1. Import the repository into [Vercel](https://vercel.com/).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Project Settings → Environment Variables**.
3. Deploy, then add your production Vercel URL (and `<your-url>/login`) to your Supabase **Redirect URLs**.
