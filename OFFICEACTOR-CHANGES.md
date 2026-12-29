# OfficeActor changes to ChatbotX

This fork (`officeactor/ChatbotX`) runs ChatbotX for OfficeActor. This file
lists every change the fork makes to ChatbotX, so upstream releases of
[ChatbotXIO/ChatbotX](https://github.com/ChatbotXIO/ChatbotX) merge without
conflicts. The integration itself is described in `CHATBOTX.md` of the
OfficeActor repository (`officeactor/frontend-2.0`).

Upstream release: `v2.4.0` (`f73fd5a60c293bbbc8b3ddfb1fe2c5df24fbe1b2`)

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
business, adds and removes members, reads the workspace's default API token for
its connector gateway, and stores the key for [OfficeActor's
AI](#officeactors-ai): `/api/officeactor/...`, guarded by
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
deactivated users. The plugin reads both through `officeActorLoginChecks` of
`@chatbotx.io/business/user`, never through `@chatbotx.io/business`: the whole
business package does not load under the partial mocks of upstream's auth
tests. Deleting a workspace uses ChatbotX's own workspace deletion
with its deadline set to now: the workspace is frozen at once and the
`purgeWorkspaces` schedule removes it on its next run. The connector token is
ChatbotX's own default token of the workspace
(`workspaceApiTokenService.resolveDefaultTokenPlaintext`, the one behind
`{{api_key}}`), minted on first use; no upstream code changes for it.

## OfficeActor's AI

OfficeActor provides the AI of its businesses' agents. ChatbotX keeps sending
its OpenAI requests as upstream does; `OPENAI_BASE_URL`, which `@ai-sdk/openai`
reads itself, leads them to a route in OfficeActor's backend that holds the real
key and counts (`CHATBOTX.md` → OfficeActor's AI in the OfficeActor repository).

- **Substitute key:** the bridge's `PUT /workspaces/<id>/ai-key` stores
  OfficeActor's key (`oa-ki-…`) as the workspace's OpenAI connection. It never
  replaces a key of the customer, also not one connected at the same moment (the
  condition is part of the insert and the `UPDATE`), leaves a workspace with only
  a Gemini key on Gemini, and refuses with `aiRouteMissing` while
  `OPENAI_BASE_URL` does not contain `/chatbot-ai/`. ChatbotX's own connect is
  not used: it checks the key at api.openai.com and overwrites. No `Connection`
  row is created. `GET` names whose key it is, never the key, whether the
  default reply can run, and in `bot` whether the bot answers at all right now
  (its switch and hours in the dashboard, which no API operation of a workspace
  token shows).
- **Customers' own keys:** `OPENAI_BASE_URL` counts for the whole installation,
  so while it leads to `/chatbot-ai/`, every OpenAI key that does not start with
  `oa-ki-` is used at `https://api.openai.com/v1` (`officeActorOwnKeySettings`,
  for texts, speech, images and embeddings). OfficeActor's backend refuses such
  keys. The exception is ChatbotX's AI Platform (since `v2.4.0`), which builds
  its models without this function (`platformProviderOf` in
  `packages/ai/src/server/platform/language-model.ts`): an OpenAI key stored
  under `/admin/ai-platform` goes to OfficeActor's route and is refused. Only a
  platform admin can store one, and it is off in every workspace until somebody
  switches it on; OfficeActor leaves it off.
- **AI disclosure:** with `OFFICEACTOR_BRANDING=true` every agent that answers
  customers is told to say that it is an AI, whatever its own prompt says, with
  every provider and key: `appendCustomerInputGuard` (automatic replies and the
  flow step "AI agent") and `buildGenerateOnlyGuardedSystemPrompt` (replies to
  comments) append it. It is an instruction to the model, no guarantee.
  OfficeActor's route recognizes a customer answer by its first line. The text is
  in both files below, because upstream's worker tests mock the ai package.
- **Text-only line:** ChatbotX sends the default reply only when the automatic
  reply to a direct message fails. Replies to comments and stories
  (`buildGenerateOnlyGuardedSystemPrompt`) and the flow step "AI agent"
  (`ai-agent-runner.ts`) therefore end with one more line, by which OfficeActor's
  route knows that its fixed sentence is the only possible answer.
- **Default reply after a tool:** since `v2.4.0` an agent with rich response on
  that used a tool (the knowledge base, for example) and then gets no usable
  answer ends with an error, and the customer reads nothing; until `v2.1.0` the
  default reply followed. `sendOfficeActorDefaultReply` sends it there again,
  with every provider and key and also without OfficeActor's variables. Without a
  default reply upstream's error stays. An agent the Global Router chose still
  sends nothing in this case, with and without rich response: upstream stops
  there on purpose and hands over no default reply.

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

## Instagram

Meta no longer offers Instagram Login ("API setup with Instagram login") to
new apps, so OfficeActor's Meta app has no Instagram card, only "Instagram
(Facebook)": an Instagram professional account connects through its
Facebook Page. Upstream offers the Instagram tile and the Instagram settings
page only with an Instagram Login card. Added lines, which apply only while
that card is missing and the Facebook card exists:

- `apps/builder/src/app/(no-sidebar)/channels/create/page.tsx`: the Facebook
  card alone enables the Instagram tile, and `?channel=instagram` as well as
  `?channel=instagram-direct` (the dialog's "Login with Instagram") lead
  straight to `/channels/instagram-facebook`.
- `apps/builder/src/app/space/[workspaceId]/(settings)/settings/channels/instagram/page.tsx`:
  the Facebook card's public settings stand in for the missing Instagram
  card, so connected accounts stay listed and can be added and disconnected.
  The added spread overrides upstream's `publicConfig` attribute; it is typed
  as optional, which TypeScript accepts after an explicit attribute.

Meta refused `instagram_manage_engagement` for OfficeActor's app on 2026-12-29,
because the app does not need it: it only covers likes, and `likeComment` skips
them on Instagram. With `OFFICEACTOR_WEB_URL` set, connecting an account no
longer asks for it; without it the scopes stay upstream's. When a release sends
likes on Instagram, request the permission at Meta and remove this change.
`integrations/instagram-facebook/src/officeactor/scopes.ts` takes it out of
`INSTAGRAM_SCOPES`, which both authorization URLs read.

## Branding

ChatbotX looks like OfficeActor's "Chatbot" while `OFFICEACTOR_BRANDING=true`
is set (in the builder and the worker; the builder's `PublicEnvScript` hands it
to the browser). Without it, ChatbotX keeps its own name, logos and "Built
with" entry, so upstream's tests run unchanged. Only the colors are always on,
because a stylesheet import cannot depend on a variable.

- **Name, logos, icon, legal pages:** `officeActorBrandDefaults` in
  `packages/business/src/officeactor/branding.ts`, spread over the defaults of
  `platform/settings.ts`: the name "Chatbot" (browser tab, thread-control
  labels, store title, system emails), OfficeActor's word mark in the sidebar,
  the oA* mark when the sidebar is collapsed, and officeactor.de's privacy
  policy and terms. The files are in `apps/builder/public/brand/officeactor/`,
  which the proxy lets through without a session. The root layout adds
  OfficeActor's favicon, home-screen icon and web app manifest.
- **Texts:** `renameChatbotX` calls ChatbotX "Chatbot" in every language's
  messages when they load, so the 21 message files stay untouched and texts a
  release adds are renamed as well.
- **Colors:** `apps/builder/src/app/officeactor.theme.css` sets the variables
  of `packages/ui/src/styles/default.css` with heavier selectors (`html:root`,
  `html:root.dark`): pink `#e91e63` as the accent, Meerblau `#005aff` in the
  charts, plain grays, in dark mode those of OfficeActor's dark website. No
  upstream color is edited.
- **"Built with chatbotx.io"** reads "Erstellt mit OfficeActor" in the
  webchat's menu, in the Messenger and Instagram menus at Meta, in the settings
  forms and as the last line of flow emails. Upstream finds the entry by its
  link, so the link stays as it is and only the label changes;
  `apps/builder/src/lib/officeactor/proxy.ts` leads that link
  (`/?ref=…&channel=…`) to https://officeactor.de. The flow email's footer
  links there directly.
- **Webchat:** new webchats start in pink; the business can change the color.
- **Language:** without a language chosen in ChatbotX, the builder and the
  webchat speak the browser's language (`Accept-Language`) if ChatbotX has it,
  otherwise English. A webchat embedded on a business's website never receives
  ChatbotX's language cookie.
- **Not changed:** the font, the light mode as the default, status and info
  colors, the comment "ChatbotX Widget" in the embed code, the placeholder
  `email@chatbotx.io` of the contact form, the npm name `chatbotx-mcp`, the
  name of the Twilio Messaging Service an SMS channel creates, the error texts
  of Meta's AI agent on WhatsApp and of Conversions that name ChatbotX, and the
  color of webchats created through the API or a template.

After merging an upstream release, run `npm run test:dev` in OfficeActor's
repository: `scripts/tests/chatbotxBranding.test.js` names color variables the
theme does not set yet, new places that name ChatbotX or "Built with", and
hooks a merge lost. Then look at the inbox, the webchat settings and the
webchat in both modes and in German and English.

## Google Ads test accounts

Google lists every test account as canceled (it has no billing), and ChatbotX
offers only `ENABLED` accounts when a workspace connects Google Ads. So a
connection could not be shown without a paid production account, which Google's
OAuth verification of the Ads project needs to see.
`integrations/google-ads/src/officeactor/test-accounts.ts` adds the accounts
with `customer.test_account` the user can reach (directly, or as clients of a
test manager through `login-customer-id`) to the candidates. Production accounts
keep upstream's rules. A failed lookup is logged and skipped and never fails the
connect. Google refuses conversion uploads to test accounts; connecting and
reading conversion actions work.

## Personal TikTok accounts

Upstream's library for personal TikTok accounts (`tca-js`,
`docs/tiktok-personal.md`) talks to TikTok's Singapore message servers only.
They refuse the session of a German account (`store-idc` US-EastRed) with
200005 right after a good login. `useGeneralMessageHosts` leads every account
whose `store-idc` is not Singapore to `im-api.tiktok.com` and
`im-ws.tiktok.com`. Tested on 2026-12-29 with a German account and tca-js
directly, from a German home connection without a proxy: reading chats and
receiving a live message work. A text reply does not: TikTok blocked it as a
possible violation of its Community Guidelines (status 3, check code 2, status
code 7195, decision `ban`, scene `sending_ban`), and it is not in the chat's
history. tca-js ignores the body of the answer to `/v1/message/send`, so
ChatbotX would show such a message as sent. Not tested: images,
old message sync, a message request, and a login through a proxy from the server.

So the channel is hidden from everybody, platform admins included, while
`OFFICEACTOR_WEB_URL` is set; without it everything stays as upstream.
Upstream's own way, the deny list under `/admin/platform-channels`, is stored in
the database and would show the channel after every new installation until
somebody hides it. `apps/builder/src/lib/officeactor/hidden-channels.ts` holds
the list instead:

- `filterPreviewChannels` leaves the channel out. It feeds the create page and
  its `?channel=tiktokPersonal` link, the settings list and
  `settings/channels/tiktokPersonal` (the "not found" page), both
  platform-channels pages, and `POST /v1/connections` (403 `channelHidden`).
  Upstream's preview allowlist, which names an address of the vendor, has no
  effect there.
- `startTiktokPersonalQrLogin` refuses every new QR login with 403
  `channelHidden`, in the settings pages and in
  `POST /v1/tiktok-personal/qr-logins`. That includes a re-scan (`accountId`),
  because another account can be scanned there.
- `testTiktokPersonalProxy` refuses with the same 403 in a workspace without such
  an account, so nobody has the server try a proxy for a channel that is not
  offered.
- The channel condition of the contact filter does not name it.

An account that is already connected keeps its row in the settings, its
disconnect button and "Reconnect" with the stored login, and its proxy can be
tested and changed. The other `/v1/tiktok-personal` endpoints still answer, and
the API documentation still lists all of them. A template in the store whose
publisher names the channel would show its tab. To offer the channel, empty the
list in `hidden-channels.ts`.

## Google Sheets

Google refused the `spreadsheets` scope for OfficeActor's app on 2026-12-12: it
opens every spreadsheet of the user. With `OFFICEACTOR_WEB_URL` set, Google
Sheets connects with `drive.file`, which opens only files the user chose in
Google's picker; without it the scope stays upstream's.

- `integrations/google-sheets/src/officeactor/scopes.ts` swaps the scope in
  `GOOGLE_SHEETS_SCOPES`, which both authorization URLs read.
- The dialogs that add and edit a spreadsheet get the button "Choose from
  Google Drive" (`apps/builder/src/lib/officeactor/google-sheet-picker.tsx`),
  which fills in name and URL. It needs `OFFICEACTOR_GOOGLE_PICKER_API_KEY` and
  a connected account, otherwise it stays away. The picker runs with a
  short-lived token the browser gets from Google for the person at the screen;
  the stored tokens never leave the server, because with them every member
  could list the Drive of whoever connected the account.
- A spreadsheet that was not chosen answers 404 at Google. The dialogs and
  `POST`/`PUT /v1/spreadsheets` then say to choose it in the picker instead of
  "URL must be valid". Once chosen, the API accepts its URL.
- Google leaves the box for Drive on its consent page unticked and connects
  without it, too. The same places then say to connect again and tick it
  (Google's 403 "insufficient authentication scopes"), because choosing the
  spreadsheet again would not help.
- All six calls of the steps (tab names, header row, values, append, update,
  clear) accept `drive.file`.

## Click-to-Message ads

Meta answered the JSON request that creates a Click-to-Message ad
(`POST /act_{adAccount}/ads`) without an id and created nothing (2026-12-09),
while the same fields as plain parameters in the Graph API Explorer created the
ad. When the answer has no id, `integrations/facebook-ads/src/officeactor/create-ad.ts`
logs Meta's answer (without the token) and sends the same fields once more as
form fields, as Meta's docs send every write, with the access token in the body.
An answer with an id keeps upstream's behavior. A custom welcome message in
upstream's format is refused by Meta with "(#1) An unknown error has occurred"
also in the Explorer; that is not changed yet, Meta's default message works.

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
| `packages/business/src/user/index.ts` | `export { officeActorLoginChecks } from "../officeactor/login-checks"` | Gives the auth plugin its two checks through the subpath `@chatbotx.io/business/user`, the way upstream's auth code reaches the business layer. |
| `packages/business/src/invitation/service.ts` | Import, `assertOfficeActorAllows("invitations")` at the start of `create`, and an early "not found" in `lookupActive` | Refuses new invitations and resolves no invitation code while the login via OfficeActor is on. |
| `apps/builder/src/app/account/page.tsx` | Import and a condition around the danger zone section | Hides the account deletion while the login via OfficeActor is on. |
| `apps/builder/src/features/workspace-members/workspace-members-table.tsx` | Prop `hideInvitations` and a condition around the invite dialog | Hides the invite button when the page asks for it. |
| `apps/builder/src/app/space/[workspaceId]/agents/page.tsx` | Import and `hideInvitations={isOfficeActorLoginEnabled()}` | Hides the invite button on the Agents page. |
| `apps/builder/src/app/space/[workspaceId]/(settings)/settings/admins/page.tsx` | Import and `hideInvitations={isOfficeActorLoginEnabled()}` | Hides the invite button on the Admins page. |
| `apps/builder/src/features/platform-credentials/scope.ts` | A platform admin check before the self-hosted `"user"` scope resolves | Only platform admins change the platform credentials ([Platform credentials](#platform-credentials)). |
| `apps/builder/src/app/(no-sidebar)/channels/create/page.tsx` | A redirect of both Instagram entries to the Facebook login and the Instagram tile for the Facebook card, both only without an Instagram card | Instagram connects through the Facebook Page ([Instagram](#instagram)). |
| `apps/builder/src/app/space/[workspaceId]/(settings)/settings/channels/instagram/page.tsx` | The Facebook card's lookup and a typed spread after `publicConfig` | The Instagram settings page works with the Facebook card ([Instagram](#instagram)). |
| `packages/business/src/platform/settings.ts` | Import and `...officeActorBrandDefaults(derived.appUrl),` at the end of `buildDefaults` | OfficeActor's name, logos, icon and legal pages ([Branding](#branding)). |
| `packages/business/src/platform/branding.ts` | Import and an early return in `ensureBrandingMenuEntry` and in `moveBrandingMenuLast` | The "Built with" entry reads "Erstellt mit OfficeActor" in the webchat and in everything sent to Meta. |
| `apps/builder/src/features/channel-connect/lib/branding-follow-ups.ts` | Import and an early return in `pushBrandingAndPersist` | The same label when Messenger or Instagram is connected. |
| `apps/builder/src/features/integration-webchat/components/persistent-menu-field.tsx` | Import and a condition around the branding row | The settings forms show OfficeActor's locked row. |
| `apps/builder/src/features/integration-webchat/components/create-webchat-form.tsx` | Import and `...officeActorWebchatDefaults(),` after `brandColor` | New webchats start in OfficeActor's pink. |
| `packages/mail/src/emails/dynamic-template.ts` | Import and an early return in `buildMjmlTemplate` | Flow emails end with "Erstellt mit OfficeActor". |
| `apps/builder/src/app/layout.tsx` | Import of `officeactor.theme.css`, import and `...officeActorMetadata(),` after `manifest` | OfficeActor's colors, favicon, home-screen icon and manifest. |
| `apps/builder/src/components/public-env-script.tsx` | `"OFFICEACTOR_BRANDING"` and `"OFFICEACTOR_WEB_URL"` in `PUBLIC_ENV_KEYS` | The switches in the browser, for the branding and for hidden channels. |
| `apps/builder/src/i18n/messages.ts` | Import and `renameChatbotX(messagesByLocale)` | "Chatbot" instead of "ChatbotX" in every language. |
| `apps/builder/src/lib/locale.ts` | Import and the browser's language at the start of `getUserLocale` | Without a chosen language, the browser's. |
| `integrations/instagram-facebook/src/apis/auth.ts` | Import and a call of `officeActorInstagramScopes` after the scopes | Connects without the permission Meta refused ([Instagram](#instagram)). |
| `integrations/tiktok-personal/src/lib/client.ts` | Import and a call of `officeActorMessageHosts` | German accounts use message servers that accept them ([Personal TikTok accounts](#personal-tiktok-accounts)). |
| `apps/builder/src/lib/workspace/preview-channels.ts` | Import and an early return in `filterPreviewChannels` | Hides personal TikTok accounts wherever a channel is offered ([Personal TikTok accounts](#personal-tiktok-accounts)). |
| `apps/builder/src/features/integration-tiktok-personal/lib/manage-tiktok-personal.ts` | Imports and a refusal in `startTiktokPersonalQrLogin` and in `testTiktokPersonalProxy` | No QR login starts and no proxy is tried while the channel is hidden. |
| `apps/builder/src/features/contact-filter/components/contact-filter-config.ts` | Import and an earlier return for `"channels"` in `resolveContactFilterOptions` | The contact filter does not name a hidden channel. |
| `integrations/google-ads/src/integration.ts` | Import and a call of `officeActorTestAccounts` in `listCandidates` | Offers Google test accounts when connecting ([Google Ads test accounts](#google-ads-test-accounts)). |
| `integrations/google-sheets/src/constants.ts` | Import and a call of `officeActorSheetsScopes` after the scopes | `drive.file` instead of `spreadsheets` ([Google Sheets](#google-sheets)). |
| `apps/builder/src/features/spreadsheets/create-spreadsheet-dialog.tsx` | Import and `OfficeActorGoogleSheetPicker` before the URL | Chooses a spreadsheet in Google's picker. |
| `apps/builder/src/features/spreadsheets/edit-spreadsheet-dialog.tsx` | The same | Chooses it again after another account was connected. |
| `apps/builder/src/features/spreadsheets/lib/google-sheets.ts` | Import and an earlier exception in the `catch` of `resolveSpreadsheetIdFromUrl` | Says how to give the Chatbot access to a spreadsheet. |
| `packages/ai/src/server/prompt-utils.ts` | Import and an early return in `appendCustomerInputGuard` | Agents say that they are an AI ([OfficeActor's AI](#officeactors-ai)). |
| `packages/ai/src/server/factory.ts` | Import, an early return in `createAIProviderInstance` and a spread in `createAIImageModelInstance`, both only for OpenAI | A customer's own OpenAI key goes to OpenAI, not to OfficeActor ([OfficeActor's AI](#officeactors-ai)). |
| `packages/ai/src/server/embedding-model.ts` | Import and an early return in `resolveEmbeddingModel` | The same for the knowledge base. |
| `apps/worker/src/integration/handlers/automated-response/replies.ts` | Imports, an early return in `buildGenerateOnlyGuardedSystemPrompt`, and a call of `sendOfficeActorDefaultReply` before the error of a rich reply without a result | The same for replies to comments and stories, with the text-only line; the default reply after a tool ([OfficeActor's AI](#officeactors-ai)). |
| `apps/worker/src/integration/handlers/shared/ai-agent-runner.ts` | Import and a conditional second `instructions` in `streamText` | The text-only line for the flow step "AI agent". |
| `integrations/facebook-ads/src/apis/ads.ts` | Import and, in `createAd`, a call of `officeActorCreateAdAsForm` when Meta's answer has no id | Creates Click-to-Message ads Meta accepts ([Click-to-Message ads](#click-to-message-ads)). |

## Added files

| File | Why |
| --- | --- |
| `OFFICEACTOR-CHANGES.md` | This list. |
| `apps/builder/src/app/api/officeactor/users/[sub]/route.ts` | Bridge: `GET`, `PUT` and `DELETE` of a user. |
| `apps/builder/src/app/api/officeactor/workspaces/[id]/route.ts` | Bridge: `GET`, `PUT` and `DELETE` of a business's workspace. |
| `apps/builder/src/app/api/officeactor/workspaces/[id]/members/[sub]/route.ts` | Bridge: `PUT` and `DELETE` of a membership. |
| `apps/builder/src/app/api/officeactor/workspaces/[id]/connector-token/route.ts` | Bridge: `GET` of the workspace's default API token for OfficeActor's connector gateway. |
| `apps/builder/src/app/api/officeactor/workspaces/[id]/ai-key/route.ts` | Bridge: `GET` and `PUT` of OfficeActor's AI key in the workspace. |
| `packages/business/__tests__/officeactor-ai-key.test.ts` | Tests that a customer's key is never overwritten, and the refusals. |
| `packages/ai/src/officeactor/ai-notice.ts` | The AI disclosure for automatic replies and the flow step "AI agent". |
| `packages/ai/__tests__/officeactor-ai-notice.test.ts` | Tests it with and without the branding. |
| `packages/ai/src/officeactor/own-key.ts` | Where a customer's own OpenAI key is used. |
| `packages/ai/__tests__/officeactor-own-key.test.ts` | Tests the addresses of texts, images and embeddings with both kinds of key. |
| `apps/worker/src/lib/officeactor/ai-notice.ts` | The same text for replies to comments and stories, and the text-only line. |
| `apps/worker/__tests__/officeactor-ai-notice.test.ts` | Tests that both texts are the same and that replies to comments carry it. |
| `apps/worker/src/lib/officeactor/default-reply.ts` | The default reply of a rich-response agent that got no answer after a tool. |
| `apps/worker/__tests__/officeactor-rich-default-reply.test.ts` | Tests it with the real AI SDK and a model that refuses the follow-up request. |
| `apps/worker/__tests__/officeactor-ai-agent-step.test.ts` | Tests the text-only line of the flow step "AI agent". |
| `apps/builder/src/lib/officeactor/bridge-route.ts` | Bridge: secret check, JSON answers, error statuses. |
| `apps/builder/__tests__/officeactor-bridge-route.test.ts` | Tests the secret check and the answers of the routes. |
| `packages/business/src/officeactor/index.ts` | Exports of the bridge service and the branding. |
| `packages/business/src/officeactor/service.ts` | Bridge service: users, workspaces, memberships, deactivation, workspace deletion, the connector token, OfficeActor's AI key, locks. |
| `packages/business/src/officeactor/schema.ts` | Validation of `sub`, workspace id and request bodies. |
| `packages/business/src/officeactor/session-version.ts` | Per-user session version in Redis for the cookie cache. |
| `packages/business/src/officeactor/login-checks.ts` | The auth plugin's checks: whether a user is deactivated, and the session version. |
| `packages/database/src/repositories/officeactor/index.ts` | Exports of the bridge repository. |
| `packages/database/src/repositories/officeactor/repository.ts` | Bridge repository: the queries of the service. |
| `packages/auth/src/officeactor/plugin.ts` | better-auth plugin: cookie cache version, no sessions for deactivated users, login via OfficeActor. |
| `packages/auth/src/officeactor/login.ts` | Login via OfficeActor: its settings and the generic OAuth provider. |
| `packages/auth/__tests__/officeactor-login.test.ts` | Tests the settings and the refused sign-ins. |
| `apps/builder/src/lib/officeactor/proxy.ts` | Sends `/auth` pages to the login via OfficeActor; leads the pages of the account deletion and the invitations to the workspace list and answers their API routes with 404; leads the link of "Erstellt mit OfficeActor" to officeactor.de. |
| `apps/builder/__tests__/officeactor-proxy.test.ts` | Tests those redirects and answers. |
| `packages/business/src/officeactor/workspace-guard.ts` | Refuses workspaces of OfficeActor users the bridge did not create. |
| `packages/business/__tests__/officeactor-workspace-guard.test.ts` | Tests the guard. |
| `packages/business/src/officeactor/blocked-features.ts` | Whether the login via OfficeActor is on, and the refusal of account deletion and invitations. |
| `packages/business/__tests__/officeactor-blocked-features.test.ts` | Tests the refusal and the account deletion. |
| `packages/business/__tests__/officeactor-invitations.test.ts` | Tests the refused invitations. |
| `apps/builder/__tests__/officeactor-platform-credentials-scope.test.ts` | Tests that only platform admins change the platform credentials when self-hosted. |
| `apps/builder/__tests__/officeactor-instagram-facebook-only.test.ts` | Tests the Instagram tile, both redirects and the settings page with only the Facebook card, and upstream's behavior with an Instagram card. |
| `integrations/instagram-facebook/src/officeactor/scopes.ts` | Leaves out `instagram_manage_engagement`. |
| `integrations/instagram-facebook/__tests__/officeactor-scopes.test.ts` | Tests the scopes of both authorization URLs, with and without OfficeActor. |
| `integrations/tiktok-personal/src/officeactor/message-hosts.ts` | Picks TikTok's message servers by the account's region. |
| `integrations/tiktok-personal/__tests__/officeactor-message-hosts.test.ts` | Tests the servers of a German and a Singapore account with the real library. |
| `apps/builder/src/lib/officeactor/hidden-channels.ts` | The channels OfficeActor does not offer, and the switch (browser and server). |
| `apps/builder/__tests__/officeactor-hidden-channels.test.ts` | Tests the hidden channel on every page that offers one, the refused QR logins, the kept connected account, and upstream's behavior without OfficeActor. |
| `integrations/google-ads/src/officeactor/test-accounts.ts` | Finds the user's Google test accounts, directly reachable ones and the clients of a test manager. |
| `integrations/google-ads/__tests__/officeactor-test-accounts.test.ts` | Tests that lookup: test clients through their manager, production accounts left out, no duplicates, failures logged without secrets. |
| `integrations/google-sheets/src/officeactor/scopes.ts` | `drive.file` instead of the `spreadsheets` scope. |
| `integrations/google-sheets/__tests__/officeactor-scopes.test.ts` | Tests the scopes of both authorization URLs, with and without OfficeActor. |
| `apps/builder/src/lib/officeactor/google-sheet-picker.tsx` | The button that opens Google's picker. |
| `apps/builder/src/lib/officeactor/google-sheet-picker.action.ts` | Hands the browser the picker's settings, without tokens. |
| `apps/builder/src/lib/officeactor/google-picker-api.ts` | Loads Google's scripts, gets the browser's token and opens the picker. |
| `apps/builder/src/lib/officeactor/google-sheet-access.ts` | The message for a spreadsheet Google refuses. |
| `apps/builder/src/lib/officeactor/google-sheet-texts.ts` | The German and English texts of the picker. |
| `apps/builder/__tests__/officeactor-google-sheets.test.ts` | Tests that no token reaches the browser, and the message. |
| `apps/builder/__tests__/officeactor-google-picker-api.test.ts` | Tests the picker's token, its views and the cancelled and blocked cases. |
| `integrations/facebook-ads/src/officeactor/create-ad.ts` | Sends a Click-to-Message ad as form fields when Meta answers the JSON request without an id. |
| `integrations/facebook-ads/__tests__/officeactor-create-ad.test.ts` | Tests the second request, its fields, upstream's path with an id and the failure without one. |
| `packages/business/src/officeactor/branding.ts` | Branding: the switch, OfficeActor's name, logos and legal pages, and the label of the "Built with" entry. |
| `packages/business/__tests__/officeactor-branding.test.ts` | Tests the switch, the platform settings and the entry, with and without the branding. |
| `packages/mail/src/officeactor/branding.ts` | Branding: the switch and the flow email with OfficeActor's footer. |
| `packages/mail/__tests__/officeactor-dynamic-template.test.ts` | Tests that the flow email differs from upstream's only in the footer. |
| `apps/builder/src/lib/officeactor/branding.ts` | Branding in the builder: the switch (browser and server), the label, the webchat color, the Meta push. |
| `apps/builder/src/lib/officeactor/branding-menu-row.tsx` | The locked "Erstellt mit OfficeActor" row of the settings forms. |
| `apps/builder/src/lib/officeactor/metadata.ts` | OfficeActor's favicon, home-screen icon and manifest. |
| `apps/builder/src/lib/officeactor/messages.ts` | `renameChatbotX`: "Chatbot" in every language's messages. |
| `apps/builder/src/lib/officeactor/locale.ts` | The browser's language when none was chosen. |
| `apps/builder/__tests__/officeactor-branding.test.ts` | Tests the texts, icons, language, webchat color, link and Meta push. |
| `apps/builder/src/app/officeactor.theme.css` | OfficeActor's colors in light and dark mode. |
| `apps/builder/public/brand/officeactor/logo.svg` | OfficeActor's word mark (the sidebar). |
| `apps/builder/public/brand/officeactor/mark.svg` | The oA* mark, square and framed on its letters (the collapsed sidebar). |
| `apps/builder/public/brand/officeactor/favicon.ico` | OfficeActor's favicon (`FE/public/favicon-v6.ico` of the OfficeActor repository). |
| `apps/builder/public/brand/officeactor/favicon.svg` | The same as SVG (`FE/public/favicon-v5.svg`). |
| `apps/builder/public/brand/officeactor/apple-touch-icon.png` | The home-screen icon (`FE/public/apple-touch-icon.png`). |
| `apps/builder/public/brand/officeactor/site.webmanifest` | The web app manifest "Chatbot". |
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
