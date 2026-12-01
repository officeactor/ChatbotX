# OfficeActor changes to ChatbotX

This fork (`officeactor/ChatbotX`) runs ChatbotX for OfficeActor. This file
lists every change the fork makes to ChatbotX, so upstream releases of
[ChatbotXIO/ChatbotX](https://github.com/ChatbotXIO/ChatbotX) merge without
conflicts. The integration itself is described in `CHATBOTX.md` of the
OfficeActor repository (`officeactor/frontend-2.0`).

Upstream release: `v1.24.0` (`544292b2190f8682e390559dcaebf317ca2f16b3`)

Update this line with every merged release. OfficeActor's test
`scripts/tests/chatbotxFork.test.js` compares the fork against this commit.

## Rules

- Configure through environment variables before changing code.
- New code goes into new files with `officeactor` in their path.
- An upstream file gets added lines only, each change marked with an
  `OfficeActor:` comment, and is listed under [Hooks](#hooks). Upstream lines
  are never rewritten or deleted.
- Hide features instead of deleting files.
- Never change anything in an `enterprise/` folder.
- Every change is listed here in the same commit.

`scripts/tests/chatbotxFork.test.js` in the OfficeActor repository enforces the
first three rules against the upstream release above.

## Bridge API

A server-to-server API through which OfficeActor's backend creates, updates
and deactivates users, creates and renames the workspace of each business and
adds and removes members: `/api/officeactor/...`, guarded by
`Authorization: Bearer <OFFICEACTOR_BRIDGE_SECRET>` and answering 404 while that
variable holds fewer than 32 characters. It is not part of ChatbotX's public
API, OpenAPI spec, CLI or MCP server. OfficeActor's identity (`sub`) is the
`accountId` of an `Account` row with `providerId` `officeactor`, or
`officeactor-deactivated` once OfficeActor deactivated the user; no table or
column is added. Calls, rules and the integration test are described in
`CHATBOTX.md` → Bridge API of the OfficeActor repository.

The chain is the usual one: route (`apps/builder/src/app/api/officeactor/`) →
service (`packages/business/src/officeactor/`) → repository
(`packages/database/src/repositories/officeactor/`). Deactivating ends running
sessions at once: the auth plugin gives better-auth's five-minute cookie cache
a per-user version that the bridge renews, and refuses new sessions of
deactivated users.

## Hooks

Upstream files with added lines, each also in the `hooks` list of
`scripts/tests/chatbotxFork.test.js`:

| File | Added lines | Why |
| --- | --- | --- |
| `packages/database/src/repositories/index.ts` | `export * from "./officeactor"` | Makes the bridge repository available as `@chatbotx.io/database/repositories`, like every other repository. |
| `packages/business/src/index.ts` | `export * from "./officeactor"` | Makes the bridge service available as `@chatbotx.io/business`. |
| `packages/auth/src/server.ts` | Import and `officeActorPlugin(),` before `nextCookies()` | Ends the sessions of deactivated users in every auth instance; `nextCookies()` must stay the last plugin. |

## Added files

| File | Why |
| --- | --- |
| `OFFICEACTOR-CHANGES.md` | This list. |
| `apps/builder/src/app/api/officeactor/users/[sub]/route.ts` | Bridge: `GET`, `PUT` and `DELETE` of a user. |
| `apps/builder/src/app/api/officeactor/workspaces/[id]/route.ts` | Bridge: `GET` and `PUT` of a business's workspace. |
| `apps/builder/src/app/api/officeactor/workspaces/[id]/members/[sub]/route.ts` | Bridge: `PUT` and `DELETE` of a membership. |
| `apps/builder/src/lib/officeactor/bridge-route.ts` | Bridge: secret check, JSON answers, error statuses. |
| `apps/builder/__tests__/officeactor-bridge-route.test.ts` | Tests the secret check and the answers of the routes. |
| `packages/business/src/officeactor/index.ts` | Exports of the bridge service. |
| `packages/business/src/officeactor/service.ts` | Bridge service: users, workspaces, memberships, deactivation, locks. |
| `packages/business/src/officeactor/schema.ts` | Validation of `sub`, workspace id and request bodies. |
| `packages/business/src/officeactor/session-version.ts` | Per-user session version in Redis for the cookie cache. |
| `packages/database/src/repositories/officeactor/index.ts` | Exports of the bridge repository. |
| `packages/database/src/repositories/officeactor/repository.ts` | Bridge repository: the queries of the service. |
| `packages/auth/src/officeactor/plugin.ts` | better-auth plugin: cookie cache version and no sessions for deactivated users. |

## Updating to a new release

```bash
git -C ChatbotX fetch upstream --tags
git -C ChatbotX merge <release tag>     # keeps the subject "Merge tag 'v…'"
```

Then set the upstream release line above to the new tag and its commit
(`git -C ChatbotX rev-parse <release tag>^{commit}`), run the OfficeActor
checks (`npm run test:dev`, `npm run chatbotx:start`) and push the fork before
recording the new submodule commit in the OfficeActor repository.
