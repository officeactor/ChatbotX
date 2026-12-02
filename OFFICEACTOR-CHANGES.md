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
and deactivates users, creates, renames and deletes the workspace of each
business and adds and removes members: `/api/officeactor/...`, guarded by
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
deactivated users. Deleting a workspace uses ChatbotX's own workspace deletion
with its deadline set to now: the workspace is frozen at once and the
`purgeWorkspaces` schedule removes it on its next run.

## Login via OfficeActor

With `OFFICEACTOR_WEB_URL`, `OFFICEACTOR_API_URL`, `OFFICEACTOR_OAUTH_CLIENT_ID`
and `OFFICEACTOR_OAUTH_CLIENT_SECRET` (32+ characters) set, OfficeActor is the
only way into ChatbotX; without them ChatbotX signs in as upstream does.

- `packages/auth/src/officeactor/login.ts` registers OfficeActor as provider
  `officeactor` of better-auth's generic OAuth (authorization code, no PKCE, no
  sign-up, emails never count as verified, so nothing is linked by email): a
  user is found only through the bridge's Account row.
- The auth plugin starts the sign-in at `GET /api/auth/officeactor/sign-in`,
  sends refused ones to OfficeActor's Chatbot page (`?fehler=anmeldung`, after
  three attempts within a minute `?fehler=schleife`), refuses every other
  sign-in (password, sign-up, magic link, password reset, social, mobile
  grants; anonymous webchat guests stay), and answers `/sign-out` with
  OfficeActor's `/abmelden`, which ChatbotX's client opens.
- The builder's proxy sends every `/auth` page to that sign-in.
- `workspaceService.create` refuses workspaces of OfficeActor users unless the
  bridge creates them with OfficeActor's 18-digit id; removing a user's last
  membership through the bridge ends its sessions.

## Hooks

Upstream files with added lines, each also in the `hooks` list of
`scripts/tests/chatbotxFork.test.js`:

| File | Added lines | Why |
| --- | --- | --- |
| `packages/database/src/repositories/index.ts` | `export * from "./officeactor"` | Makes the bridge repository available as `@chatbotx.io/database/repositories`, like every other repository. |
| `packages/business/src/index.ts` | `export * from "./officeactor"` | Makes the bridge service available as `@chatbotx.io/business`. |
| `packages/auth/src/server.ts` | Import and `officeActorPlugin(),` before `nextCookies()` | Ends the sessions of deactivated users and runs the login via OfficeActor in every auth instance; `nextCookies()` must stay the last plugin. |
| `apps/builder/src/proxy.ts` | Import and a call of `officeActorProxy` before the public-route check | Sends ChatbotX's `/auth` pages to the login via OfficeActor. |
| `packages/business/src/workspace/service.ts` | Import and `await assertOfficeActorWorkspaceCreation(props)` at the start of `create` | Only the bridge creates workspaces of OfficeActor users. |

## Added files

| File | Why |
| --- | --- |
| `OFFICEACTOR-CHANGES.md` | This list. |
| `apps/builder/src/app/api/officeactor/users/[sub]/route.ts` | Bridge: `GET`, `PUT` and `DELETE` of a user. |
| `apps/builder/src/app/api/officeactor/workspaces/[id]/route.ts` | Bridge: `GET`, `PUT` and `DELETE` of a business's workspace. |
| `apps/builder/src/app/api/officeactor/workspaces/[id]/members/[sub]/route.ts` | Bridge: `PUT` and `DELETE` of a membership. |
| `apps/builder/src/lib/officeactor/bridge-route.ts` | Bridge: secret check, JSON answers, error statuses. |
| `apps/builder/__tests__/officeactor-bridge-route.test.ts` | Tests the secret check and the answers of the routes. |
| `packages/business/src/officeactor/index.ts` | Exports of the bridge service. |
| `packages/business/src/officeactor/service.ts` | Bridge service: users, workspaces, memberships, deactivation, workspace deletion, locks. |
| `packages/business/src/officeactor/schema.ts` | Validation of `sub`, workspace id and request bodies. |
| `packages/business/src/officeactor/session-version.ts` | Per-user session version in Redis for the cookie cache. |
| `packages/database/src/repositories/officeactor/index.ts` | Exports of the bridge repository. |
| `packages/database/src/repositories/officeactor/repository.ts` | Bridge repository: the queries of the service. |
| `packages/auth/src/officeactor/plugin.ts` | better-auth plugin: cookie cache version, no sessions for deactivated users, login via OfficeActor. |
| `packages/auth/src/officeactor/login.ts` | Login via OfficeActor: its settings and the generic OAuth provider. |
| `packages/auth/__tests__/officeactor-login.test.ts` | Tests the settings and the refused sign-ins. |
| `apps/builder/src/lib/officeactor/proxy.ts` | Sends `/auth` pages to the login via OfficeActor. |
| `apps/builder/__tests__/officeactor-proxy.test.ts` | Tests those redirects. |
| `packages/business/src/officeactor/workspace-guard.ts` | Refuses workspaces of OfficeActor users the bridge did not create. |
| `packages/business/__tests__/officeactor-workspace-guard.test.ts` | Tests the guard. |

## Updating to a new release

```bash
git -C ChatbotX fetch upstream --tags
git -C ChatbotX merge <release tag>     # keeps the subject "Merge tag 'v…'"
```

Then set the upstream release line above to the new tag and its commit
(`git -C ChatbotX rev-parse <release tag>^{commit}`), run the OfficeActor
checks (`npm run test:dev`, `npm run chatbotx:start`) and push the fork before
recording the new submodule commit in the OfficeActor repository.
