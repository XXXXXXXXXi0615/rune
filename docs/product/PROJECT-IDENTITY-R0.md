# PROJECT IDENTITY R0 — Registration and Risk Inventory

**Status: REGISTERED / NOT AUTHORIZED FOR EXECUTION**

Proposed identity:

- Product / Project: **Noctivelle**
- Folder: **noctivelle-app**
- Character: **Rune**

No rename, global replacement, storage migration, remote change, deployment change, or working-directory move is authorized by this document.

## Dependency inventory

| Area | R0 inspection target | Primary risk | Required protection before execution |
| --- | --- | --- | --- |
| Project folder | Local checkout, managed worktrees, scripts, screenshots | Broken absolute paths and active processes | Stop or hand off processes; path manifest; rollback plan |
| Package identity | `package.json`, lockfile, package scripts | Tooling and artifact name drift | Confirm publish/deploy consumers; narrow package edit |
| Development commands | Vite, Playwright, helper scripts, task runners | Commands retain old CWD or paths | Search exact path references; smoke test every entry point |
| IDE workspace | VS Code/Codex/workspace metadata, launch tasks | Stale workspace roots | Inventory user-owned settings before changing them |
| Absolute local paths | Docs, reports, test evidence, scripts, caches | Broken links and non-portable tests | Classify generated evidence versus live dependency |
| Visible brand copy | App title, metadata, settings, onboarding, docs | Accidental domain-term replacement | Owner-approved copy map; visual review |
| Character identity | Rune assets and dialogue | Conflating product and character names | Keep Rune canonical; explicit replacement exclusions |
| Storage | localStorage keys, IndexedDB names, repository namespaces | User data loss or parallel empty stores | Compatibility reader/writer plan; backup; migration tests; rollback |
| Native shells | Capacitor iOS/Android identifiers and display names | Broken signing or app identity | Separate platform decision; signing and upgrade plan |
| Git references | Remote URLs, branch automation, hooks, CI | Disconnecting repository or automation | Read-only inventory first; explicit approval per remote mutation |
| Deployment | Site/project IDs, build roots, environment variables | New empty deployment or broken callbacks | Provider inventory; staged alias/cutover plan |
| Documentation artifacts | Report paths, screenshots, deep links | Historical evidence becomes misleading | Preserve historical names; add redirects/index notes instead of rewriting history |

## Storage compatibility decision required

Existing keys and schema identifiers containing `lunartide` are compatibility identifiers, not mere branding strings. R0 must choose and document one strategy before any implementation:

1. Keep legacy keys indefinitely while changing only visible branding; or
2. Versioned migration with read-old/write-new, idempotence, backup, verification, and rollback.

A global string replacement is prohibited under both strategies.

## Proposed execution gates

1. Freeze and hash all storage owners, schema files, scripts, deployment files, and native identifiers.
2. Produce an exact reference inventory grouped as visible brand, compatibility identifier, historical evidence, path dependency, or external resource.
3. Select storage and IndexedDB compatibility strategy with owner approval.
4. Define active-process and worktree handoff; never rename the directory while the user server or tools are using it.
5. Execute in reversible phases: visible copy, tooling paths, folder/workspace, external references, then optional storage migration.
6. Run dual-engine, build, native-shell, persistence, reload, backup/restore, deployment, and rollback acceptance.

## Explicit non-actions in this phase

- No `lunartide-react` folder rename.
- No package rename.
- No global `lunartide` replacement.
- No localStorage or IndexedDB key change.
- No user-data mutation.
- No Git remote, deployment, native bundle, or IDE workspace mutation.
- No restart of the user's development server.
