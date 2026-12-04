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
  membership through the bridge ends its sessions. The check runs only while
  the login is on, so the fork's tests and installations without it work as
  upstream.

## Hidden and blocked features

While the login via OfficeActor is on, OfficeActor decides who has an account
and who belongs to which workspace, so two of ChatbotX's features are hidden and
refused; without the login they work as upstream.

- **Account deletion** would cut a user off its OfficeActor `sub`.
  `userService.requestAccountDeletion` refuses it (403 `officeActorManaged`,
  covering the account page's dialog and `DELETE /api/v1/me`), the account page
  hides its danger zone, and the proxy leads `/account/delete` and
  `/delete-account` to the workspace list and answers `/api/auth/account/handoff`
  with 404.
- **Invitations** would add members OfficeActor does not know about.
  `invitationService.create` refuses new ones (403 `officeActorManaged`), no
  code resolves any more, so `/invitations/<code>` and its accept action find
  nothing, the members table on the Agents and Admins pages shows no invite
  button, and the proxy leads `/invitations` to the workspace list and answers
  `/api/invitations/...` with 404.

Upstream's formatter would indent the JSX the account page and the members
table wrap in a condition. Their added lines therefore carry a
`biome-ignore format` comment inside the condition, so the upstream lines stay
unchanged.

## Platform credentials

The developer apps of the channels (Meta, WhatsApp, TikTok and the others) are
platform credentials: one row per type that every workspace uses, entered by
a platform admin under `/admin/platform-credentials`. Upstream's
`resolveCredentialScopedUserId` checks the admin only for the `"platform"`
scope; self-hosted, its `"user"` scope resolves to the same platform-wide row,
so any signed-in user could overwrite or delete those credentials through the
settings actions (Stripe's own scope guards against exactly that). The added
lines in `apps/builder/src/features/platform-credentials/scope.ts` refuse both
scopes to anyone who is no platform admin unless the edition is cloud, where
`"user"` writes the reseller's own row as before. This holds with and without
the login via OfficeActor.

## Start on Render

OfficeActor runs the images of builder, worker and realtime on Render
(`scripts/chatbotx/render.yaml` in the OfficeActor repository). Render replaces
an image's entrypoint and command with the service's Docker Command and hands
over internal host names and generated passwords one by one, so each of these
images carries `/usr/local/bin/officeactor-start.sh` (from its
`docker/rootfs/`, which the Dockerfiles copy as before). It builds
`DATABASE_URL`, `REDIS_URL` and `JAVASCRIPT_EXECUTOR_URL` from `CHATBOTX_DB_*`,
`CHATBOTX_REDIS_*` and `CHATBOTX_EXECUTOR_HOSTPORT`, URL-encoding the passwords,
takes `OFFICEACTOR_OAUTH_CLIENT_ID`, `OFFICEACTOR_OAUTH_CLIENT_SECRET` and
`OFFICEACTOR_BRIDGE_SECRET` from the `CHATBOTX_*` names of the environment
group OfficeActor's backend shares, and then runs the command given after it,
for example `sh /usr/local/bin/officeactor-start.sh /usr/local/bin/docker-entrypoint.sh serve`.
Without those variables it only runs that command. The three copies are
identical (`scripts/tests/chatbotxRender.test.js` checks it).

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
| `packages/business/src/user/service.ts` | Import and `assertOfficeActorAllows("accountDeletion")` at the start of `requestAccountDeletion` | Refuses ChatbotX's account deletion while the login via OfficeActor is on. |
| `packages/business/src/invitation/service.ts` | Import, `assertOfficeActorAllows("invitations")` at the start of `create`, and an early "not found" in `lookupActive` | Refuses new invitations and resolves no invitation code while the login via OfficeActor is on. |
| `apps/builder/src/app/account/page.tsx` | Import and a condition around the danger zone section | Hides the account deletion while the login via OfficeActor is on. |
| `apps/builder/src/features/workspace-members/workspace-members-table.tsx` | Prop `hideInvitations` and a condition around the invite dialog | Hides the invite button when the page asks for it. |
| `apps/builder/src/app/space/[workspaceId]/agents/page.tsx` | Import and `hideInvitations={isOfficeActorLoginEnabled()}` | Hides the invite button on the Agents page. |
| `apps/builder/src/app/space/[workspaceId]/(settings)/settings/admins/page.tsx` | Import and `hideInvitations={isOfficeActorLoginEnabled()}` | Hides the invite button on the Admins page. |
| `apps/builder/src/features/platform-credentials/scope.ts` | A platform admin check before the self-hosted `"user"` scope resolves | Only platform admins change the platform credentials ([Platform credentials](#platform-credentials)). |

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
| `apps/builder/src/lib/officeactor/proxy.ts` | Sends `/auth` pages to the login via OfficeActor; leads the pages of the account deletion and the invitations to the workspace list and answers their API routes with 404. |
| `apps/builder/__tests__/officeactor-proxy.test.ts` | Tests those redirects and answers. |
| `packages/business/src/officeactor/workspace-guard.ts` | Refuses workspaces of OfficeActor users the bridge did not create. |
| `packages/business/__tests__/officeactor-workspace-guard.test.ts` | Tests the guard. |
| `packages/business/src/officeactor/blocked-features.ts` | Whether the login via OfficeActor is on, and the refusal of account deletion and invitations. |
| `packages/business/__tests__/officeactor-blocked-features.test.ts` | Tests the refusal and the account deletion. |
| `packages/business/__tests__/officeactor-invitations.test.ts` | Tests the refused invitations. |
| `apps/builder/__tests__/officeactor-platform-credentials-scope.test.ts` | Tests that only platform admins change the platform credentials when self-hosted. |
| `apps/builder/docker/rootfs/usr/local/bin/officeactor-start.sh` | Start on Render: builds the connection URLs, then runs the builder's own command. |
| `apps/worker/docker/rootfs/usr/local/bin/officeactor-start.sh` | The same for the worker. |
| `apps/realtime/docker/rootfs/usr/local/bin/officeactor-start.sh` | The same for the realtime gateway. |

## Updating to a new release

```bash
git -C ChatbotX fetch upstream --tags
git -C ChatbotX merge <release tag>     # keeps the subject "Merge tag 'v…'"
```

Then set the upstream release line above to the new tag and its commit
(`git -C ChatbotX rev-parse <release tag>^{commit}`), run the OfficeActor
checks (`npm run test:dev`, `npm run chatbotx:start`) and push the fork before
recording the new submodule commit in the OfficeActor repository.
