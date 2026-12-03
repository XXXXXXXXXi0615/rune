# Lunartide Architecture

## Tech Stack

* React
* TypeScript
* Vite
* Zustand
* Capacitor

---

# Routes

| Route            | Page               |
| ---------------- | ------------------ |
| /                | HomePage           |
| /chat            | ChatPage           |
| /chat-inbox      | ChatInboxPage      |
| /memory          | MemoryPage         |
| /calendar        | CalendarPage       |
| /music           | Music              |
| /moon-reading    | MoonReadPage       |
| /profile         | ProfilePage        |
| /settings        | SettingsPage       |
| /pet-appearance  | PetAppearancePage  |
| /diet           | MoonDietPage       |
| /system-activity | SystemActivityPage |

---

# Core Stores

## useAppStore

Main application state.

Contains:

* user profile
* memories
* settings
* AI configuration
* MoonRead data
* calendar data

Persistence:

* localStorage

---

## musicStore

Music player state.

Contains:

* playlist
* current track
* volume
* playback status

---

## useDrawerStore

Drawer system.

Used by:

* Todo
* Countdown
* Attachment Drawer

---

## useModalStore

Modal system.

Used by:

* Quick Mood
* Settings
* Chat Background

---

# Active Systems

## Home

Main dashboard.

Dependencies:

* ChatHeatmap
* MoonReadCard
* MiniPlayer

---

## Chat

Dependencies:

* MessageList
* MessageBubble
* ChatInput
* AttachmentDrawer

---

## Memory

Dependencies:

* DiaryPanel
* QuickJournalForm
* MemoryDetail

---

## MoonRead

HTML library and reading system.

Do not remove.

Dependencies:

* MoonReadPage
* localStorage

---

## Music

Current music implementation.

Dependencies:

* Music.tsx
* Music.module.css
* useAudioPlayer
* useAudioVisualizer
* musicStore

---

## Pet System

Dependencies:

* PetWidget
* PetAppearancePage
* petImages

Do not remove.

---

# Protected Areas

Do not delete:

* MoonReadPage
* PetAppearancePage
* useAppStore
* musicStore
* App.tsx

Without explicit instruction.

---

# Dependency Graph

## HomePage (`/`)
```
HomePage
├─ Card
├─ QuickMoodSheet
├─ CoupleCapsule
├─ ChatHeatmap
├─ ThemeToggle
├─ MoonReadCard
├─ LunaMessage
├─ TodoIcon
├─ MoonIcon
├─ useAppStore (displayName, todos, memoryEntries, activityLogs)
├─ useModalStore (activeSheet, openSheet, closeSheet)
├─ useDrawerStore (openDrawer)
├─ useNow (local hook)
└─ computeMemoryStats / toLocalDateString / t / getLanguage
```

## Music (`/music`)
```
Music
├─ LunaMessage
├─ useAppStore (language)
├─ useMusicStore (renameTrack)
├─ useAudioPlayer
├─ useAudioVisualizer
├─ generatePixelCover
├─ formatMusicTime
├─ getTrackDisplayName
└─ Music.module.css
```

## CalendarPage (`/calendar`)
```
CalendarPage
├─ Header
├─ BackButton
├─ Card
├─ CalendarView
├─ TodoSection
├─ CountdownSection
├─ WaterSection
├─ TodoSheet
├─ useAppStore (todos, countdowns, water, memoryEntries, diaryEntries, music, resetWaterIfNeeded)
├─ useLocation / useNavigate
└─ t / getLanguage
```

## MoonReadPage (`/moon-reading`)
```
MoonReadPage
├─ Header
├─ Card
├─ loadPreviews / addPreview / updatePreview / deletePreview (localStorage via htmlPreviews)
├─ useRef / useState
└─ (no Zustand stores)
```

## MemoryPage (`/memory`)
```
MemoryPage
├─ Header
├─ BackButton
├─ Card
├─ QuickJournalForm
├─ MemoryDetail
├─ DiaryPanel
├─ HealthImportSheet / SleepLineIcon
├─ MoodIcon / LocationIcon
├─ LunaMessage
├─ EmotionHeatmap (inline)
├─ LunaMapComment (inline)
├─ renderMoonWindow (inline, uses htmlPreviews)
├─ useAppStore (memoryEntries, healthRecords, locations, deleteMemoryEntry)
├─ useSearchParams
├─ computeMemoryStats / formatStatsSummary
├─ formatSleepDuration
└─ t
```

## MoonDietPage (`/diet`)
```
MoonDietPage
├─ Header
├─ BackButton
├─ MealTicket (inline)
├─ AddMealModal (inline)
├─ useAppStore (mealEntries, addMealEntry, deleteMealEntry)
└─ t / getLanguage
```

## ChatPage (`/chat/luna`)
```
ChatPage
├─ ChatHeader
├─ MessageList
├─ ChatInput
├─ EmojiPanel
├─ ChatBackgroundModal
├─ ChatStatusSheet
├─ RuntimeLogTimeline
├─ useAppStore (messages, partner, sendText, petWidget, updateSettings, deleteMessage, addMemoryEntry, aiConfig, providers, addUsagePoints, chatContacts, setChatContactStatus, addTodo, addRuntimeLog)
├─ useDrawerStore (openDrawer)
├─ useToastStore (showToast)
├─ useDrawer (attachment)
├─ loadBackground / buildBackgroundCSS
├─ resolveLunaPresence
├─ detectIntent / generateIntentThinking / generateIntentReply
├─ estimateAnxietyScore
└─ t
```

## ChatInboxPage (`/chat`)
```
ChatInboxPage
├─ AvatarImage
├─ Link / useNavigate
├─ useAppStore (language, chatContacts, messages, partner, providers, activityLogs, agentRuntimeLogs)
└─ t
```

## SystemActivityPage (`/chat/system`)
```
SystemActivityPage
├─ Link / useNavigate
├─ useAppStore (language, activityLogs, clearActivityLogs)
└─ t
```

## SettingsPage (`/settings`)
```
SettingsPage
├─ Header
├─ BackButton
├─ ProfileEditSheet
├─ AiConnectionEntry
├─ AiUsageDashboard
├─ PromptStudio
├─ ToolsCenter
├─ ProviderCenter
├─ SettingsModal
├─ CheckIcon
├─ useAppStore (language, profile, partner, aiConfig, petWidget, chatContacts, updateSettings, setLanguage)
├─ useToastStore (showToast)
├─ resolveLunaPresence
├─ createLunartideBackup / restoreLunartideBackup / serializePersistedStore
└─ t
```

## PetAppearancePage (`/pet-appearance`)
```
PetAppearancePage
├─ Header
├─ BackButton
├─ Card
├─ DefaultPetIcon (inline)
├─ FramePreview (inline)
├─ useAppStore (petWidget, updateSettings)
├─ useToastStore (showToast)
├─ getPetImage / savePetImage / deletePetImages (IndexedDB)
├─ compressImageFile / compressedImageName
└─ t
```

## ProfilePage (`/profile`)
```
ProfilePage
├─ Header
├─ BackButton
├─ Card
├─ useAppStore (profile, updateProfile, updateSettings)
├─ useAssetUrl (local hook)
├─ saveAsset / getAsset (IndexedDB)
└─ (no Zustand stores beyond useAppStore)
```

---

# Protected Zone

Never modify without explicit instruction:

* src/App.tsx

* src/store/useAppStore.ts

* src/store/storage.ts

* src/store/assets.ts

* src/pages/ChatPage.tsx

* src/pages/MemoryPage.tsx

* src/pages/MoonReadPage.tsx

* src/components/layout/AppShell.tsx

* src/components/layout/BottomNav.tsx

* CLAUDE.md

* PROJECT_CONTEXT.md

* ARCHITECTURE.md

* DESIGN.md

* AGENT_RULES.md

---

# Critical Flows

Chat Flow
ChatInboxPage
→ ChatPage
→ useAppStore.messages
→ AI Provider

Memory Flow
MemoryPage
→ useAppStore.memoryEntries
→ DiaryPanel
→ MemoryDetail

Music Flow
Music
→ useMusicStore
→ MiniPlayer
→ AudioContext

MoonRead Flow
MoonReadPage
→ htmlPreviews.ts
→ localStorage
→ HTML Preview Sandbox

---

# Technical Debt

High

* assets.ts dynamic import warning
* bundle > 500KB
* no runtime route protection
* PetAppearancePage lacks visible navigation

Medium

* MiniPlayer global coupling
* MoonRead localStorage limits
* unused drawer branches

Low

* dead CSS cleanup
* unused icon exports

---

# Validation Checklist

Before completion:

1. npm run build
2. Check routes
3. Check imports
4. Check store usage
5. Report modified files
