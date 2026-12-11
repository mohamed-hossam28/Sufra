# Issue tracker

Use GitHub Issues via `gh` for this repository. Run commands from the repository root so `gh` can resolve the repository from its Git remote.

| Task | Command |
| --- | --- |
| Publish a ticket or spec | `gh issue create --title "..." --body-file <path>` |
| Fetch a ticket and its discussion | `gh issue view <number> --json number,title,body,labels,comments` |
| List the triage queue | `gh issue list --state open --label needs-triage` |
| Add or remove a label | `gh issue edit <number> --add-label <label>` or `--remove-label <label>` |
| Comment | `gh issue comment <number> --body-file <path>` |
| Close a ticket | `gh issue close <number>` |

## Sub-issues and dependencies

Use `gh issue create --parent <parent>` for a new child or `gh issue edit <parent> --add-sub-issue <child>` for an existing one.

Use native GitHub issue dependencies to record blockers. Get the blocker's database ID with `gh api repos/{owner}/{repo}/issues/<blocker> --jq .id`. Set the dependency with `gh api --method POST repos/{owner}/{repo}/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`. If native dependencies are unavailable, put `Blocked by: #<blocker>` at the top of the child issue.

For `wayfinder`, use one issue labeled `wayfinder:map` and link its tickets as sub-issues. Tag each child `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, or `wayfinder:task`. If sub-issues are unavailable, link children from the map's task list and add `Part of #<map>` to each child. Claim the first open, unassigned child in map order whose blockers are closed with `gh issue edit <number> --add-assignee @me`. Record the resolution on the issue, close it, and link supporting context from the map.

## Pull request triage

**PRs as a request surface: no.**

If enabled, use `gh pr view <number> --comments` and `gh pr diff <number>` to inspect external PRs. Apply the same triage roles with `gh pr edit` and use `gh pr comment` or `gh pr close` when the workflow calls for it.
