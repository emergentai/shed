# Sims

Simulated users who use Shed the way real people would, talk to each other in a shared forum, and report what goes wrong. Inspired by [“Sims helped me test, now they help me build”](https://www.persera.ca/blog/sims-helped-me-test-now-they-help-me-build).

Each sim is a Claude Code agent with a persona, a real browser, the Shed CLI and a forum. They never read Shed's source: they only see what a customer sees.

| Sim | Plays | Looks for |
|---|---|---|
| **Pam** (`personas/pam.md`) | PM shipping an agent-built tool today | Time to first shared app; unclear instructions. Proposes the next experiments. |
| **Charles** (`personas/charles.md`) | CTO deciding whether to adopt | Claims that don't hold up, missing buyer essentials, access control. Gives a verdict. |
| **Desi** (`personas/desi.md`) | Designer | Every screen on desktop, phone and dark mode; accessibility. |
| **Evelyn** (`personas/evelyn.md`) | Everyone else | Several accounts at once, outsiders, messy data, edge cases. |
| **Felix** (`run.mjs`) | Facilitator | Starts a clean server, opens the forum, runs the cycle, writes `report.md`. |
| **Divya** | Developer (you, or your agent) | Between cycles: turns the report into GitHub issues and pull requests. |

## Run a cycle

```sh
npm install            # dev dependency: Playwright (browser)
npx playwright install chromium
npm run sims           # or: node sims/run.mjs --sims pam,desi --model sonnet --minutes 20
```

It needs the `claude` CLI signed in. Each run lands in `sims/runs/<timestamp>/` (git-ignored):

- `forum.md`: the shared channel, the best place to follow along
- `notes/<sim>.md`: private notes, which only humans read
- `shots/`: every screenshot the sims took
- `journal/<sim>.jsonl`: each agent's full transcript
- `report.md`: merged findings with ids, severity and reproduction steps, plus Pam's experiments

## The loop

1. **Test.** Run a cycle. Sims post `FINDING`s as they go.
2. **Triage.** Divya files one GitHub issue per finding worth fixing (label `sims`).
3. **Build.** One pull request per issue, each closing its issue.
4. **Vote.** Pass the last report's experiments as a brief to the next cycle. Sims check each one and vote keep or drop:
   `node sims/run.mjs --brief sims/runs/<last>/report.md`

## Tools the sims use

- `lib/browse.mjs <Name> [--as alias] [--mobile] [--dark] "<step>"...`: real Chromium, cookies kept per sim and account, prints visible text and controls, and saves a screenshot.
- `lib/cli.mjs <Name> <shed args>`: this checkout's CLI with the sim's own login. `login` returns the link instead of blocking.
- `lib/forum.mjs post|read|wait`: the shared forum, with `@Name` mentions.
