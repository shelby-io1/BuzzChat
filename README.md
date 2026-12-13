# BuzzChat

> **Feel the buzz, join the chat.**

BuzzChat is a modern, real-time messaging and social communication web app combining **WhatsApp-style chats, voice notes, calls, polls & statuses**, **Telegram-style groups, anonymous spaces, channels & communities**, **Instagram-style privacy & themes**, and an **X-style short text feed (Buzz)**—built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **WebRTC**, and **Supabase** (Authentication, PostgreSQL with Row Level Security, Realtime, and Storage).

---

## Features

### Real-Time Messaging (`Chats` Tab — 1-on-1 DMs)
- **Dedicated Direct Chats** — Clean 1-on-1 inbox with horizontal scrollbar-free filter pills (`All`, `Unread`, `Favourites`, `Requests`, and Custom Chat Lists) and a consistent `+ New` button.
- **Voice Messages** — WhatsApp-style live voice recorder right inside the composer (real-time Web Audio RMS waveform, live timer, Pause/Resume, Cancel, cross-browser WebM/MP4 support up to 5 minutes) paired with a custom 28-bar clickable seekable waveform player featuring `1x` / `1.5x` / `2x` playback speed and auto-pause across notes.
- **Minimalist Composer with Sliding `+` Tray** — Clean keypad bar with an integrated Emoji picker and a single rotating `+` button that smoothly slides open **Camera**, **Gallery**, **Polls**, **Location**, **Documents**, and **Event**:
  - **In-Chat Camera** — Tap to snap a photo or hold to record a video (Snapchat-style), with front/back camera flip.
  - **Location Sharing** — Detect live GPS coordinates or search any place via OpenStreetMap, preview the pin, and send interactive map cards with an **Open in Maps** link.
  - **Event Sharing** — Create scheduled events (title, date, time, optional location & description) rendered as calendar leaf cards with one-click **Add to Calendar** (`.ics`) export.
  - **Media & Document Optimization** — Automatic client-side image downsizing, compact thumbnails, inline video playback, full-screen lightbox viewer, and document downloads up to **15 MB** via private signed URLs.
- **Pinned Messages** — Pin one or multiple messages in any conversation; jump directly to pinned items from the top banner or expandable **All (N)** drawer, live-synced via Realtime.
- **Message Forwarding** — Multi-select forward modal across direct chats and groups supporting text, images, videos, documents, voice messages, locations, events, and polls, with a **Settings → Privacy** toggle to show or hide the *"Forwarded"* label.
- **Interactive Polls & Voting** — Create single- or multi-choice polls (2–8 options) with animated live percentage bars, real-time vote syncing, expandable **View votes** breakdowns, and admin/creator **Close poll** controls.
- **3-State Message Ticks & Thread Navigation** — Single tick (sent), double tick (delivered), double blue tick (read), opens directly at the latest messages or an inline **`N New Messages`** divider before unread incoming messages.
- **Rich Message Interactions & Deletion** — Swipe-to-reply (touch gesture), edit sent text messages, clickable blue URLs, single emoji reaction per user per message, in-chat search with jump-to-message, and **Delete for me** / **Delete for everyone** (with optional silent delete).
- **Live Presence & Accurate Last Seen** — Real-time online indicators, tab-visibility tracking, live heartbeat, instant offline `last_seen_at` sync, and typing indicators.

### Dedicated `Groups` Tab (Groups, Anonymous Groups, Channels & Communities)
All multi-member spaces live inside one unified **Groups** tab with horizontal scrollbar-free filter pills (`All`, `Groups`, `Anonymous`, `Channels`, `Communities`) and a `+ New` creator menu:
- **Standard Groups** — Multi-member group chats with admin roles, group metadata editing, `@` mentions autocomplete (`@everyone`, `@admins`, `@username` with keyboard navigation & inline highlight chips), polls, voice notes, pinned messages, and group audio/video calls.
- **Anonymous Groups (Full Anonymity)** — Special group conversations where **every member (including admins)** participates exclusively under a per-group **anonymous alias & mask avatar** (emoji + color badge). Prompts members to choose or randomize an identity on first join, allows editing anytime from the Group Info panel unless an admin enables **Lock anonymous aliases**, masks sender names/replies/pins/mentions/poll votes/typing indicators/member lists, and disables calling to prevent caller-ID leaks.
- **Channels** — One-way broadcast spaces enforced by both UI and PostgreSQL RLS: only **Admins** can post messages, media, or polls; subscribers can read, react, and vote in polls.
- **Communities** — Umbrella hubs that organize multiple linked Groups, Anonymous Groups, and Channels together with an automatically created **Announcements** channel.

### 10-Action Chat Organization & Privacy Controls
Every direct conversation includes a full WhatsApp-style portal context menu:
- **Pin chat**, **Mute alerts**, **Add to Favourites**, and **Custom Chat Lists** (`Work`, `Family`, `Friends`, etc.)
- **Archive** — Always-accessible **Archived** row at the top of Chats.
- **Lock Chat (PIN Protected)** — Protect private threads with a SHA-256 hashed 4–6 digit PIN; locked threads move into a dedicated **Locked chats** section, stay hidden from search, and mask notification previews.
- **Info**, **Clear chat** (for you only), **Block / Unblock** (enforced across messaging, calls, statuses, and Buzz posts in Postgres RLS), and **Delete chat** (deletes direct chats for you only while keeping the other person's history intact).

### Voice, Video & Multi-Party Group Calls
- **Peer-to-Peer WebRTC Calling (DTLS-SRTP)** — Direct voice & video calls plus **Group Audio & Video Calls** using a multi-party WebRTC mesh over Supabase Realtime Broadcast.
- **Add People Mid-Call** — Invite additional contacts into any active 1-on-1 or group call, automatically expanding into a responsive multi-participant grid.
- **Mobile-Ready Camera Controls** — Mute, toggle video, and front/back camera flipping (with Android Camera2 HAL-safe track switching).
- **Unified Calls Tab** — Single-page call log (all & missed calls together) with live search, **Add** quick-call picker (hides logs while open), **Schedule Call** (with optional chat invite messages), **Favourites**, **Edit** mode (select & delete logs or clear all), and a **Call Info (`i`)** modal alongside Audio/Video callback buttons.

### Unified `Buzz` Tab (24h Status + Anonymous Status Viewing + X-Style Feed)
- **Responsive Laptop Split Layout** — Full-width 24h **Status** bar across the top, a sticky left column with **Add Post**, **Your Activity** stats (Buzzes, Likes, Statuses), and clickable live **Trending `#hashtags`**, plus an independently scrollable right-hand **Feed** (stacks cleanly into a single vertical column on mobile).
- **24-Hour Statuses** — Horizontal story strip with a smooth sliding **Camera** & **Write** menu on **My Status**, customizable text status colors, photo statuses, live viewer lists, and direct reply-to-DM.
- **Anonymous Status Viewing** — Complete two-sided privacy system backed by strict Supabase RLS & `SECURITY DEFINER` RPCs:
  - **Global `Anonymous View: ON / OFF` Toggle** at the top of the Status section (saved to `user_settings`).
  - **Status Owner Control (`Allow anonymous viewers`)** in **Settings → Privacy** — when OFF, statuses are automatically hidden from viewers who have Anonymous View enabled (and blocked server-side without ever revealing viewer identity).
  - **Custom Secret Identity** in **Settings → Privacy** — customize or randomize your secret display name (e.g., `Silent Fox`, `Midnight Wolf`, `Hidden Sparrow`) and anonymous avatar with live preview; non-unique and non-searchable.
  - **Masked Viewer List & Historical Snapshot Preservation** — Status owners see secret display name, anonymous avatar, `"Anonymous viewer"` badge, and timestamp (never receiving real `viewer_id`, username, email, or profile photo); changing your secret identity or toggle affects future views only.
  - **Safe Reply Disclosure** — Replying to a status while viewing anonymously displays a clear disclosure banner and requires explicit confirmation before revealing your identity.
- **X-Style Text Buzz Feed** — 280-character composer with circular character counter, clickable `#hashtags`, `@mentions`, and links; `For You`, `Connections`, and `My Buzzes` filters; **Like**, **Repost**, inline **Reply threads**, **Send to Chat**, and 4 database-enforced audiences (**Public · Everyone**, **Connections only**, **Favourites**, **Controlled list**).

### Privacy-First Discovery, QR Codes, Custom Themes & 7-Section Settings
- **Public & Private Accounts** — Public by default; switch to **Private** to require Instagram-style Message Requests (1 intro text message before accept), hide bio/email/online/24h statuses from non-connections, and auto-accept pending incoming requests when switching back to Public.
- **Smart Directory Search & QR Scanner** — Exact `@username` search, opt-in `Allow search by name`, zero-dependency QR generator (`ShareHandleModal`), and live camera + gallery **QR Code Scanner** (`QrScannerModal` via native `BarcodeDetector` + `jsQR` fallback).
- **Flexible Authentication** — Sign in with either **email** or **@username**, plus verification links and OTP codes (supports **Brevo** via Supabase Custom SMTP).
- **Custom Theme Studio & Auth-Aware Separation** — `Light`, `Dark`, `System`, and **`Custom`** themes with 8 Instagram/WhatsApp-inspired presets, chat wallpaper patterns, custom wallpaper photo uploads with dimness slider, 11 per-element color pickers, automatic contrast warnings, and an animated theme-aware logo. Custom themes persist per user while Login/Register fall back to default Light/Dark.
- **7-Section Settings** — **Account**, **Privacy** (unified sticky **Save Privacy Settings** bar + **Updated Privacy Settings** summary card, Account Public/Private, Visibility & Receipts, Anonymous Status Viewing & Secret Identity, Discovery/Deletions/Forwarded label, Chat Lock PIN, Blocked Contacts), **Chats**, **Appearance**, **Notifications**, **Help and Feedback**, and **Invite a Friend**.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, React Router v7 |
| Styling & Icons | Tailwind CSS v4, Lucide React, Motion |
| Real-Time Calls & Audio | WebRTC (DTLS-SRTP P2P & Multi-Party Mesh), Web Audio API & MediaRecorder |
| Backend & Database | Supabase (PostgreSQL, Auth + Custom SMTP / Brevo, Realtime, Storage, RLS) |
| Deployment | Vercel (SPA routing configured via `vercel.json`) |

---

## Project Structure

```text
BuzzChat/
├── public/                     # Static assets & theme-matched SVG favicon
├── supabase/
│   └── schema.sql              # Complete idempotent schema (23 tables, RLS, RPCs, triggers, Realtime & Storage)
├── src/
│   ├── components/
│   │   ├── auth/               # ProtectedRoute, SupabaseSetupView
│   │   ├── chat/               # ConversationPanel, MessageBubble, MessageComposer, InfoDrawer,
│   │   │                       # VoiceMessagePlayer, PollCard, LocationCard, EventCard
│   │   ├── modals/             # AnonymousAliasModal, CallModal, CameraCaptureModal, ChatListsModal,
│   │   │                       # ChatLockPinModal, CreateCommunityModal, CreateEventModal,
│   │   │                       # CreatePollModal, ForwardMessageModal, MediaLightbox, NewChatModal,
│   │   │                       # NewGroupModal, QrScannerModal, ShareHandleModal, ShareLocationModal,
│   │   │                       # StatusViewerModal
│   │   ├── ui/                 # Avatar, BuzzChatLogo, ConfirmDialog, EmptyState, ErrorBoundary
│   │   └── workspace/          # NavigationRail, ConversationListPane, GroupsPane, BuzzPane,
│   │                           # CallsPane, SearchPane, ProfilePane, SettingsPane, CustomThemeEditor
│   ├── contexts/               # AuthContext, ThemeContext, ToastContext
│   ├── hooks/                  # useWebRTCCall (1-on-1 & multi-party mesh calling)
│   ├── lib/                    # Supabase client initialization
│   ├── pages/                  # LoginPage, RegisterPage, WorkspacePage
│   ├── services/               # auth, buzz, chatControl, community, contact, conversation,
│   │                           # message, settings, status, storage services
│   ├── types/                  # TypeScript domain models
│   └── utils/                  # anonymousHelpers, callHelpers, conversationHelpers, formatters,
│                               # pollHelpers, qrCode, richMessageHelpers, themePresets, voiceHelpers
├── .env.example                # Environment variable template
├── vercel.json                 # Vercel SPA fallback rewrite rules
└── vite.config.ts              # Vite + React + Tailwind CSS v4 configuration
```

---

## Getting Started

### Prerequisites
- **Node.js** 18+ (or **Bun**)
- A free [Supabase](https://supabase.com/) project
- *(Optional)* A free [Brevo](https://www.brevo.com/) account for reliable production auth emails via Custom SMTP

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
- **23 Tables:** `profiles`, `user_settings`, `contacts`, `conversations`, `conversation_members`, `messages`, `message_receipts`, `message_reactions`, `attachments`, `message_deletions`, `pinned_messages`, `polls`, `poll_options`, `poll_votes`, `communities`, `community_members`, `user_statuses`, `status_views`, `buzz_posts`, `buzz_likes`, `chat_lists`, `chat_list_items`, and `user_blocks`
- **Indexes:** Trigram (`pg_trgm`) indexes for fast username, display name, and message search, unique per-group anonymous alias indexes, plus poll, pin, community, feed, and audience indexes
- **Triggers & RPCs:** Auto profile/settings creation, account privacy sync + Private→Public request auto-accept, username login resolver (`resolve_login_email`), privacy-aware directory search (`search_directory_users`), space/group/channel/community creation (`create_space_conversation`, `create_community`), per-group anonymous identity updates (`update_my_anonymous_identity`), privacy-isolated anonymous status viewing (`get_status_anonymous_permissions`, `get_my_status_views`, `record_status_view`), message request accept/decline/guards, silent delete preview re-sync, delivery receipt batching (`mark_pending_messages_delivered`), block enforcement (`is_blocked_between`), channel admin-only send guards, and Buzz audience visibility (`can_view_buzz_post`)
- **Row Level Security (RLS):** Strict owner-, member-, and audience-scoped policies across all 23 tables
- **Realtime Publication:** Live replication for messages, receipts, reactions, pinned messages, polls, poll votes, conversations, members, communities, profiles, and statuses
- **Storage Buckets:** Public `avatars` bucket and private `chat-attachments` bucket with conversation-member access policies

### 4. Configure Auth Redirect URLs & Optional Brevo SMTP

1. In Supabase under **Authentication → URL Configuration**, add your app URL and `/login` (e.g., `http://localhost:3000` and `http://localhost:3000/login`) to **Redirect URLs**.
2. *(Recommended for production)* Under **Authentication → SMTP Settings**, enable **Custom SMTP** with **Brevo** (`smtp-relay.brevo.com`, port `587`, your Brevo SMTP login, and your Brevo SMTP key `xsmtpsib-...`) to avoid Supabase's default email rate limits.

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
- **Anonymous Status Viewing** isolates viewer identities at the database level: direct `SELECT` on `status_views` is limited to `viewer_id = auth.uid()`, historical views are immutable, and status owners retrieve viewer lists exclusively via `get_my_status_views`, which returns `NULL` for `viewer_id`, `username`, and `avatar_url` on all anonymous views.
- **Chat Lock PINs** are hashed with **SHA-256** before being stored in `user_settings`.

---

## Deployment (Vercel)

BuzzChat includes a [`vercel.json`](./vercel.json) rewrite rule so client-side routes (`/login`, `/register`, `/app`, `/app/groups`, `/app/groups/:id`, `/app/buzz`, `/app/calls`, `/app/search`, `/app/profile`, `/app/chat/:id`, etc.) work seamlessly on refresh:

1. Import the repository into [Vercel](https://vercel.com/).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Project Settings → Environment Variables**.
3. Deploy, then add your production Vercel URL (and `<your-url>/login`) to your Supabase **Redirect URLs**.
