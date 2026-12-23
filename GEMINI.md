# GEMINI.md — Standing Rules for Zetex

These rules govern every working session on this repository. Follow them without exception:

1. **Read Before Acting:** At the start of every session, read `SPEC.md`, `ARCHITECTURE.md`, and `TASKS.md` before planning or writing any code.
2. **Work Only From `TASKS.md`:** Never start ad-hoc work or unplanned features. Only execute tasks explicitly listed in `TASKS.md`.
3. **Add New Work First:** If a new bugfix, prerequisite, or feature is discovered, add it to `TASKS.md` (with "done when" criteria and a verification step) *before* doing the work.
4. **Track Progress & Deviations:** Tick off completed tasks (`[x]`) in `TASKS.md` only after running and passing their verification step. Log any architectural, scope, or tooling deviation in `DECISIONS.md` (date, decision, reason).
5. **Spec vs. Code Disagreement:** If existing code and `SPEC.md` (or `ARCHITECTURE.md`) disagree, **stop immediately and ask the user** which one is the source of truth before modifying either.
6. **Zero Fabricated Metrics:** Never hardcode, mock, or fabricate benchmark scores, latency numbers, token counts, or test outputs. Every number displayed in the UI, README, or Cheat Bench must come from a real, reproducible execution.
7. **Protect Shared EC2 Services:** When deploying to `13.60.129.92`, never stop, overwrite, or conflict with existing services (`fuse.service` on `3000`, `postgresql@16-main` on `5432`, `tranche-*` on `8789`/`8790`, or existing Caddy site blocks). Always use `/opt/zetex` and port `8800`.
