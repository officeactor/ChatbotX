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

## Hooks

Upstream files with added lines: none yet. Each one gets a row here (file,
added lines, why) and an entry in the test's `hooks` list.

## Added files

| File | Why |
| --- | --- |
| `OFFICEACTOR-CHANGES.md` | This list. |

## Updating to a new release

```bash
git -C ChatbotX fetch upstream --tags
git -C ChatbotX merge <release tag>     # keeps the subject "Merge tag 'v…'"
```

Then set the upstream release line above to the new tag and its commit
(`git -C ChatbotX rev-parse <release tag>^{commit}`), run the OfficeActor
checks (`npm run test:dev`, `npm run chatbotx:start`) and push the fork before
recording the new submodule commit in the OfficeActor repository.
