# BuzzChat

> **Feel the buzz, join the chat.**

BuzzChat is an editorial, real-time desktop and mobile messaging application built with **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Supabase** (Authentication, PostgreSQL with Row Level Security, Realtime, and Storage).

---

## Features

### Real-Time Messaging
- **Direct & Group Chats** — Start 1-on-1 direct messages or create multi-member group conversations with atomic creation RPCs.
- **Live Presence & Typing Indicators** — See who is online, last-seen timestamps, and live typing indicators powered by Supabase Realtime.
- **Rich Message Interactions** — Reply to specific messages, edit sent messages, soft-delete messages, and toggle emoji reactions.
- **Delivery & Read Receipts** — Track per-message delivery and read statuses (with optional privacy toggle).
- **In-Chat Search & Navigation** — Search messages within a conversation and jump straight to matched or replied-to messages.

### Conversations & Group Management
- **Organize Chats** — Pin important conversations, mute notifications, or archive threads into a dedicated Archived view.
- **Group Admin Controls** — Edit group title, description, and avatar; add/remove participants; promote or demote admins; leave or delete groups.
- **Conversation Info Drawer** — Inspect contact profiles, view group membership, and browse shared media and documents.

### Media & File Sharing
- **Image & Document Attachments** — Upload images (`PNG`, `JPG`, `WEBP`, `GIF`, `AVIF`) and documents up to **15 MB** to private, member-scoped Supabase Storage buckets.
- **Media Lightbox & Downloads** — Preview shared images in a lightbox using time-limited signed URLs and download attachments directly.

### Contacts, Profiles & Settings
- **Directory & Contacts** — Search users by username or full name (backed by `pg_trgm` trigram indexes), save contacts with custom nicknames, and inspect profiles.
- **Profile Customization** — Update display name, username (with live availability checks), bio, and avatar image.
- **Preferences & Themes** — Light, dark, and system themes; desktop notifications; sound alerts; online status visibility; read receipts toggle; and `Enter` to send preference.
- **Responsive Layout** — Multi-pane desktop workspace with a mobile-friendly navigation flow and safe-area support.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, React Router v7 |
| Styling & Icons | Tailwind CSS v4, Lucide React, Motion |
| Backend & Database | Supabase (PostgreSQL, Auth, Realtime, Storage) |
| Deployment | Vercel (SPA routing configured via `vercel.json`) |

---

## Project Structure

```text
BuzzChat/
├── public/                     # Static assets & favicon
├── supabase/
│   └── schema.sql              # Full PostgreSQL schema, RLS policies, RPCs, triggers, Realtime & Storage setup
├── src/
│   ├── components/
│   │   ├── auth/               # ProtectedRoute, SupabaseSetupView
│   │   ├── chat/               # ConversationPanel, MessageBubble, MessageComposer, InfoDrawer
│   │   ├── modals/             # NewChatModal, NewGroupModal, MediaLightbox
│   │   ├── ui/                 # Avatar, BuzzChatLogo, ConfirmDialog, EmptyState, ErrorBoundary
│   │   └── workspace/          # NavigationRail, ConversationListPane, ContactsPane, ProfilePane, SettingsPane
│   ├── contexts/               # AuthContext, ThemeContext, ToastContext
│   ├── lib/                    # Supabase client initialization
│   ├── pages/                  # LoginPage, RegisterPage, WorkspacePage
│   ├── services/               # auth, contact, conversation, message, settings, storage services
│   ├── types/                  # TypeScript interfaces for chat domain models
│   └── utils/                  # Conversation helpers & date/file formatters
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

1. Open your Supabase dashboard and navigate to the **SQL Editor**.
2. Paste and run the full script from [`supabase/schema.sql`](./supabase/schema.sql).

This single idempotent migration provisions:
- **9 Tables:** `profiles`, `user_settings`, `contacts`, `conversations`, `conversation_members`, `messages`, `message_receipts`, `message_reactions`, and `attachments`
- **Indexes:** Trigram (`pg_trgm`) indexes for fast username, display name, and message search
- **Triggers & Functions:** Automatic profile/settings creation on sign-up, conversation last-message preview sync, admin role guard, username availability check (`is_username_available`), and atomic conversation RPCs (`create_direct_conversation`, `create_group_conversation`)
- **Row Level Security (RLS):** Strict member- and owner-scoped policies across every table
- **Realtime Publication:** Live replication for messages, receipts, reactions, conversations, members, and profiles
- **Storage Buckets:** Public `avatars` bucket and private `chat-attachments` bucket with conversation-member access policies

### 4. Configure Auth Redirect URLs

In your Supabase dashboard under **Authentication → URL Configuration**, add your application URL and `/login` (for example, `http://localhost:3000` and `http://localhost:3000/login`) to **Redirect URLs** so email confirmation links return cleanly to BuzzChat.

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

## Deployment (Vercel)

BuzzChat includes a [`vercel.json`](./vercel.json) rewrite rule so client-side routes (`/login`, `/register`, `/app`, `/app/chat/:id`, etc.) work seamlessly on refresh:

1. Import the repository into [Vercel](https://vercel.com/).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Project Settings → Environment Variables**.
3. Deploy, then add your production Vercel URL (and `<your-url>/login`) to your Supabase **Redirect URLs**.
