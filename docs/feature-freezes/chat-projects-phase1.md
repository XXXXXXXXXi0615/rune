# Chat Projects Phase 1 — Feature Freeze

Status: **FROZEN**  
Frozen on: 2026-09-20  
Reopen policy: this boundary may change only through an explicit Chat Projects follow-up phase.

## Canonical ownership

| Concern | Canonical owner |
| --- | --- |
| Conversations | `useAppStore.conversations` |
| Project metadata | `useAppStore.chatProjects` |
| Project membership | `Conversation.projectId` |
| Messages | existing `Conversation.messages` |
| Persistence | existing `lunartide_data` payload |
| Presentation | `ConversationList` |
| Conversation route | `/chat/:conversationId` |

There is one conversation collection and one project-metadata collection. Project membership is a nullable reference on the conversation; a project must not duplicate membership in a `conversationIds` array.

## Frozen schema contract

```ts
interface ChatProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  archived?: boolean;
}

interface Conversation {
  projectId?: string;
}
```

The following shape is forbidden:

```ts
interface ChatProject {
  conversationIds: string[];
}
```

`Conversation.projectId` remains the sole membership owner.

## Frozen behavior

Phase 1 must retain all of the following:

- create, rename, archive, and delete project metadata;
- expand and collapse project sections;
- create a canonical conversation within a project;
- move an existing conversation into a project;
- move a conversation back to 未分類;
- preserve project metadata and membership across reload.

Deleting a project deletes only its metadata. It must not delete conversations or messages. Every conversation referencing the deleted project is retained and its `projectId` becomes `undefined`.

## Freeze boundary

Without an explicit reopen, Phase 1 must not grow any of the following:

- Project Files, Project Memory, Project Context, Project Prompt, or Project Instructions;
- provider-per-project or model-per-project configuration;
- knowledge base, sharing, members, or permissions;
- nested folders or project-specific routes;
- a second Project store or a second Conversation collection.

Phase 1.1 must not start implicitly.

## Acceptance baseline

- Project ownership/unit tests: 6/6
- Chromium/WebKit project E2E: 8/8
- Conversation route/action regression: 12/12
- Vitest: 1611/1611
- TypeScript: PASS
- Production build: PASS
- `git diff --check`: PASS
- Responsive: 360 / 390 / 430 / 1440 PASS
- Runtime console/page errors: 0

## Exact manifest

### Production

- `src/types/index.ts`
- `src/store/storage.ts`
- `src/store/useAppStore.ts`
- `src/components/chat/ConversationList.tsx`
- `src/pages/ChatInboxPage.tsx`
- `src/styles/chat.css`

### Tests

- `src/features/chat/chatProjects.test.ts`
- `e2e/chat-projects-phase1.spec.ts`
- Existing conversation route/action suites were executed as regression evidence; the Phase has no modified regression-test hunks outside the two files above.

### Documentation and evidence

- `docs/reports/chat-projects-phase1.md`
- `docs/reports/evidence/chat-projects-phase1/projects-360.png`
- `docs/reports/evidence/chat-projects-phase1/projects-390.png`
- `docs/reports/evidence/chat-projects-phase1/projects-430.png`
- `docs/reports/evidence/chat-projects-phase1/projects-1440.png`
- `docs/feature-freezes/chat-projects-phase1.md`

## Checkpoint disposition

The feature contract is frozen, but a standalone Git checkpoint is deferred. All tracked production owners contain unrelated, pre-existing mixed-phase changes, and `src/components/chat/ConversationList.tsx` is an untracked shared owner whose Phase 1 hunks cannot be staged independently as a valid file. Staging whole files would capture unrelated or protected work; staging only the remaining files would produce an incomplete checkpoint.

**Standalone checkpoint = DEFERRED**
