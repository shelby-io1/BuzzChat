# ChatFlow — Unified Architecture & Implementation Plan

ChatFlow is a real-time desktop-first messaging application built with React, TypeScript, Tailwind CSS, and Supabase (Auth, PostgreSQL, Realtime, Storage) for Vercel deployment, anchored in an editorial Olive & Warm Parchment design system with full light and dark theme support.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> This revised plan integrates your Tier 1 architectural decisions with the full Tier 2 implementation scope and Tier 3 quality audit & Vercel production-readiness phase. Approve when ready to begin Milestone 1.

- **Authentication (Confirmed + Tier 2)**: Email and password registration and login with email verification, persistent sessions, automatic `profiles` & `user_settings` provisioning, logout, and protected application routes.
- **Navigation Architecture (Confirmed)**: Narrow vertical icon rail beside the conversation list on desktop (Chats, Contacts, Archived, Profile, Settings, Theme toggle, Sign Out), adapting cleanly to tablet and mobile viewports.
- **Messaging & Group Scope (Confirmed + Tier 2)**: Complete real-time 1:1 and admin-managed group messaging with message replies, editing, deletion (with confirmation dialogs), emoji reactions, delivery & read receipts, typing indicators, online presence, conversation pin/archive/mute/delete, image & document attachments, Light/Dark themes, and user settings.
- **Supabase Environment Requirement**: Connects via `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never exposing any `service_role` key). Includes a complete `supabase/schema.sql` migration script and a clean setup screen if environment variables are not yet configured.

---

### 1. Overview & Core Concept

- **What It Does**: Delivers a complete, production-grade real-time messaging workspace featuring authenticated user accounts, personal profiles, contact discovery/management, 1:1 and group threads, rich message interactions (replies, edits, deletions, reactions, receipts), file/image sharing with preview & download, global/in-chat search, and customizable Light/Dark themes.
- **Target Audience**: Users seeking a refined, focused desktop messaging client with quiet editorial typography and disciplined spatial hierarchy.
- **Key Value**: Combines full real-time multi-user capabilities (Supabase PostgreSQL + RLS + Realtime + Storage) with consistent Olive & Warm Parchment aesthetics and rigorous accessibility, performance, and security standards.

---

### 2. User Experience & Visual Design

#### Visual Identity & Dual-Theme System — Olive & Warm Parchment

- **Aesthetic Direction**: Understated editorial luxury. Crisp `1px` structural borders, matte organic surfaces, zero purple/blue gradients, zero glassmorphism, zero decorative pulsing dots, and zero static pill enclosures around metadata.
- **Light Theme Palette (60-30-10 Budget)**:
  - *60% Canvas*: Soft Ivory (`#F5F0E5`) for message canvas, auth surface, and modal backgrounds; Warm Parchment (`#E9E2D0`) for sidebar list pane, composer bar, and incoming message bubbles.
  - *30% Structure & Ink*: Deep Olive (`#303D32`) for the left navigation rail and outgoing bubbles; Border (`#D8D0BE`) for hairline dividers; Dark Ink (`#282B25`) for primary copy; Muted Olive (`#A6A17F`) for secondary metadata, timestamps, and date separators.
  - *10% Focused Accent*: Forest Sage (`#596B4F`) for primary CTAs, active tabs, unread counters, focus rings, and read-receipt checkmarks.
- **Dark Theme Palette (Harmonized Olive Dark)**:
  - Driven via `@custom-variant dark (&:where(.dark, .dark *));` and semantic CSS variables (`--cf-canvas`, `--cf-surface`, `--cf-rail`, `--cf-bubble-in`, `--cf-bubble-out`, `--cf-ink`, `--cf-muted`, `--cf-border`, `--cf-accent`), using deep matte olive-charcoal surfaces (`#1C221D`, `#242C25`, `#303D32`) paired with Warm Parchment (`#E9E2D0`) and Soft Ivory (`#F5F0E5`) text for >= 4.5:1 WCAG AA contrast.

#### Typography & Hierarchy

- **Font Pairing**:
  - `Lora` (600) for editorial headings, ChatFlow wordmark, auth titles, empty-state headers, and modal titles (`text-wrap: balance`).
  - `DM Sans` (400, 500, 600) for all interface controls, conversation lists, and message content.
  - `tabular-nums` strictly applied to message timestamps, unread counts, and file sizes.

#### Three-Part Desktop Interface & Responsive Layout

```
┌──────┬───────────────────────┬─────────────────────────────────┬──────────────────────────┐
│ Rail │  Left Sidebar Pane    │         Center Panel            │  Right Info Panel        │
│ 64px │     310px–340px       │          Flex (1fr)             │   320px (Collapsible)    │
├──────┼───────────────────────┼─────────────────────────────────┼──────────────────────────┤
│Chats │ Header + New Chat/Grp │ Header (Status/Typing/Search/   │ Contact / Group Profile  │
│Cont. │ Search Conversations  │         Mute/Info Toggle)       │ Description (Editable)   │
│Arch. │ Filter (All / Unread) ├─────────────────────────────────┤ Shared Media Grid        │
│      │ Pinned & Recent Chats │ Message History                 │ Shared Documents List    │
│Prof. │ • Avatar + Presence   │ • Date Separators               │ Group Members & Admin    │
│Sett. │ • Preview / Typing    │ • Reply Quotes, Edit/Delete     │   Controls (Add/Remove/  │
│Theme │ • Unread + Pin/Mute   │ • Reactions + Read Receipts     │   Promote/Leave/Delete)  │
│Out   │                       ├─────────────────────────────────┤                          │
│      │                       │ Reply Bar + Composer (Emoji,    │                          │
│      │                       │   Image/Doc Upload, Send)       │                          │
└──────┴───────────────────────┴─────────────────────────────────┴──────────────────────────┘
```

- **Desktop (`>= 1200px`)**: All four columns (Rail + Sidebar + Center + optional Right Drawer) visible simultaneously.
- **Laptop / Tablet (`768px–1199px`)**: Rail + Sidebar + Center; Right Info Panel opens as a slide-over drawer.
- **Mobile (`< 768px`)**: Full-screen single-pane view switching between Sidebar list and Active Conversation with a compact bottom navigation bar (`<= 15%` viewport height) and drawer overlays.

#### Screen-by-Screen Coverage

1. **Login & Registration + Email Verification**: Protected routes redirect unauthenticated visitors to Login; Registration collects full name, username, email, and password, triggers verification email, and handles resend/error states.
2. **Main Messaging Dashboard**: Three-part shell with active rail section, pinned/unpinned conversation sorting, unread filter, archived view, and editorial zero-state canvas when no thread is selected.
3. **1:1 & Group Conversations**: Chronological threads with date separators, sender names in groups, inline reply previews (click to jump/highlight), inline message editing (`(edited)` label), message deletion with confirmation dialog, emoji reactions bar, delivery (`sent`/`delivered`/`read`) checkmarks, live typing indicator, and attachment uploader.
4. **Contacts Directory**: Search all registered users, add/remove saved contacts (with confirmation), edit contact nickname, view profile details, and start or resume 1:1 chats.
5. **User Profile & Settings**: Edit display name, username, bio, and avatar; toggle Light/Dark theme, desktop/sound notifications, read receipts, online presence visibility, password update, and logout.
6. **Media & Document Viewer**: Lightbox modal for full-resolution image inspection with sender/timestamp/size metadata and download, plus structured document rows with MIME badge text, size, and download action.
7. **Global & In-Chat Search**: Sidebar search across conversation titles, contacts, and message content; in-conversation search bar to step through matching messages.
8. **Empty, Loading & Error States**: Geometry-matched skeletons, offline/reconnecting indicator, accessible confirmation dialogs for destructive actions, toast feedback, and a clean Supabase setup guide when env vars are absent.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Client-Direct Supabase + PostgreSQL RLS for Vercel**:
  - *Chosen Approach*: Use `@supabase/supabase-js` directly from React for Auth, PostgREST, Realtime, and Storage, paired with strict PostgreSQL RLS policies and `vercel.json` SPA routing.
  - *Why*: Eliminates custom WebSocket servers, scales cleanly on Vercel, and enforces authorization at the database layer rather than relying on frontend filtering.
- **Decision 2 — Normalized Schema Including `attachments`, `message_receipts`, and `user_settings`**:
  - *Chosen Approach*: Separate `attachments`, `message_receipts`, `message_reactions`, and `user_settings` tables linked by cascading foreign keys.
  - *Why*: Keeps `messages` lean for high-frequency scrolling/searching while enabling fast shared-media queries in the right drawer and per-user delivery/read tracking in groups.
- **Decision 3 — Subscription Lifecycle Hygiene**:
  - *Chosen Approach*: Centralize Realtime channel management in dedicated hooks/services keyed by user ID and active conversation ID, always tearing down channels via `supabase.removeChannel` on unmount or switch, and applying idempotent state reducers (`upsert` by `id`).
  - *Why*: Prevents duplicate WebSocket listeners, stale closures, and memory leaks during rapid conversation switching.
- **Decision 4 — Tier 3 Quality & Security Gate**:
  - *Chosen Approach*: Reserve a dedicated post-implementation audit pass to inspect visual consistency, test all messaging/group/attachment flows, verify keyboard/WCAG AA contrast across Light & Dark modes, check RLS & secret boundaries, and run `npm run lint` + `npm run build`.
  - *Why*: Catches subtle layout drift, accessibility gaps, and subscription edge cases before shipping to Vercel.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

#### Component Hierarchy & Module Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                       Router & Global Providers                         │
│  ErrorBoundary ── ThemeProvider ── AuthProvider ── ToastProvider        │
└───────────────┬─────────────────────────────────────────┬───────────────┘
                │ Public Routes                           │ ProtectedRoute
                ▼                                         ▼
┌───────────────────────────────┐       ┌─────────────────────────────────┐
│ Auth Views                    │       │ WorkspaceProvider (Realtime     │
│ • LoginPage                   │       │   Presence, Conversations,      │
│ • RegisterPage                │       │   Unread & Typing Store)        │
│ • VerifyEmailPage             │       └────────────────┬────────────────┘
└───────────────────────────────┘                        │
                                                         ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         AppShell (3-Pane Layout)                        │
│  NavigationRail ── SidebarPane (ChatsList | ContactsView |              │
│                    ProfileView | SettingsView | ArchivedChats)          │
│                 ── ChatWorkspace (Header | MessageFeed | ReplyBanner |  │
│                    Composer | InChatSearch)                             │
│                 ── InfoDrawer (ProfileDetails | SharedMedia |           │
│                    SharedDocuments | GroupAdminPanel)                   │
│                 ── Modals (NewGroupModal, AddContactModal,              │
│                    MediaLightbox, ConfirmDialog)                        │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│             Typed Service Layer & Supabase Client Boundary              │
│  authService │ conversationService │ messageService │ contactService    │
│  storageService │ settingsService │ realtimeService                     │
└─────────────────────────────────────────────────────────────────────────┘
```

#### Database Schema Proposal (PostgreSQL + RLS + Storage)

- **`profiles`**: `id (uuid PK -> auth.users)`, `username (text unique not null)`, `full_name (text not null)`, `avatar_url (text)`, `bio (text)`, `last_seen_at (timestamptz)`, `created_at`, `updated_at`.
- **`user_settings`**: `user_id (uuid PK -> profiles.id on delete cascade)`, `theme ('light' | 'dark' | 'system')`, `desktop_notifications (boolean)`, `sound_enabled (boolean)`, `show_online_status (boolean)`, `show_read_receipts (boolean)`, `updated_at`.
- **`contacts`**: `id (uuid PK)`, `owner_id (uuid -> profiles.id)`, `contact_user_id (uuid -> profiles.id)`, `nickname (text)`, `created_at`; `unique(owner_id, contact_user_id)` and `check(owner_id <> contact_user_id)`.
- **`conversations`**: `id (uuid PK)`, `type ('direct' | 'group')`, `title (text)`, `description (text)`, `avatar_url (text)`, `created_by (uuid -> profiles.id)`, `last_message_at (timestamptz)`, `created_at`, `updated_at`.
- **`conversation_members`**: `conversation_id (uuid -> conversations.id on delete cascade)`, `user_id (uuid -> profiles.id on delete cascade)`, `role ('admin' | 'member')`, `is_pinned (boolean default false)`, `is_archived (boolean default false)`, `is_muted (boolean default false)`, `joined_at (timestamptz)`, `last_read_at (timestamptz)`, `PK (conversation_id, user_id)`.
- **`messages`**: `id (uuid PK)`, `conversation_id (uuid -> conversations.id on delete cascade)`, `sender_id (uuid -> profiles.id)`, `reply_to_id (uuid -> messages.id on delete set null)`, `content (text)`, `message_type ('text' | 'image' | 'document')`, `edited_at (timestamptz)`, `deleted_at (timestamptz)`, `created_at (timestamptz)`. Indexed on `(conversation_id, created_at desc)` and GIN text search on `content`.
- **`message_receipts`**: `message_id (uuid -> messages.id on delete cascade)`, `user_id (uuid -> profiles.id on delete cascade)`, `delivered_at (timestamptz)`, `read_at (timestamptz)`, `PK (message_id, user_id)`.
- **`message_reactions`**: `id (uuid PK)`, `message_id (uuid -> messages.id on delete cascade)`, `user_id (uuid -> profiles.id on delete cascade)`, `emoji (text not null)`, `created_at`; `unique(message_id, user_id, emoji)`.
- **`attachments`**: `id (uuid PK)`, `message_id (uuid -> messages.id on delete cascade)`, `conversation_id (uuid -> conversations.id on delete cascade)`, `uploader_id (uuid -> profiles.id)`, `storage_path (text not null)`, `file_name (text not null)`, `file_size (bigint not null)`, `mime_type (text not null)`, `kind ('image' | 'document')`, `created_at`.
- **RLS & Security Safeguards**:
  - `SECURITY DEFINER` helpers `is_conversation_member(conv_id, uid)` and `is_conversation_admin(conv_id, uid)` prevent infinite RLS recursion while enforcing strict membership boundaries on `conversations`, `conversation_members`, `messages`, `message_receipts`, `message_reactions`, and `attachments`.
  - Message edits and soft deletions enforce `sender_id = auth.uid()` inside RLS `UPDATE` policies.
  - Group updates and member additions/removals enforce `is_conversation_admin(conversation_id, auth.uid())`, while members can update their own `is_pinned`/`is_archived`/`is_muted`/`last_read_at` or remove themselves to leave.
  - Storage buckets (`avatars`, `chat-attachments`) enforce authenticated object path policies and signed/validated URL access; zero `service_role` keys appear in client code.

#### Development Milestones (Tier 2 Implementation + Tier 3 Audit)

1. **Milestone 1 — Design System, Routing, Supabase Config & Auth**: Configure `Lora` + `DM Sans` fonts, Light/Dark CSS variables, `supabase/schema.sql`, typed Supabase client + env setup guard, React Router, Login, Registration, Email Verification, and Protected Routes.
2. **Milestone 2 — Three-Part Desktop Shell & Conversations Sidebar**: Build Icon Rail, Conversations List (pin/archive/mute/delete, unread counts, search, filter), Contacts directory & user search, Profile editor, and Settings (including Light/Dark theme persistence).
3. **Milestone 3 — Core Real-Time Messaging, Replies, Edits, Deletions & Reactions**: Implement message stream with date separators, optimistic send, Postgres Changes subscriptions (deduplicated), Broadcast typing indicators, Presence online status, delivery/read receipts, inline edit, soft delete with confirmation, replies, and emoji reactions.
4. **Milestone 4 — Group Administration, Attachments & Media Viewer**: Implement New Group modal, right-hand Info Drawer (shared media grid, shared documents list, admin-managed member controls, group description/avatar editing), Supabase Storage uploads, Lightbox image viewer, and document downloads.
5. **Milestone 5 — Tier 3 Design Audit, Refinement & Vercel Readiness**: Perform full visual/UX, responsive, accessibility (keyboard/WCAG AA), performance, and security audit across every screen; add `vercel.json` and document exact Vercel env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`); verify `npm run lint` and `npm run build`; deliver concise audit report.
