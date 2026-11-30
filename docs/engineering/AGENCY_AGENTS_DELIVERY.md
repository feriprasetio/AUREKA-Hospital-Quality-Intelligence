# Agency Agents — AUREKA engineering delivery protocol

Adopts selected principles from [Agency Agents, pinned commit](https://github.com/msitarzewski/agency-agents/tree/8ae6164602c95ca78828b148b9052460ee426885) (MIT). This is a local adaptation, not an installation or claim of autonomous parallel agents. Existing AGENTS.md, DESIGN.md, clinical contracts and security rules take precedence. Do not execute upstream scripts, introduce runtime dependencies, transfer patient data or credentials, or install mutable agent definitions automatically.

## Coordination and evidence

Use hierarchical coordination: one accountable integrator, independent work streams only where file ownership and data contracts do not conflict, then reviewer and release gates. When separate agents cannot actually run, state that roles are review perspectives of one executor. Do not label self-review independent.

| Work stream | Agency roles | Required output |
| --- | --- | --- |
| Architecture and integration | Multi-Agent Systems Architect, Software Architect, Backend Architect, Data Engineer | Canonical source, grain, version, scope, read/write boundaries, reconciliation and negative cases |
| UI | Frontend Developer, UX Architect, UI Designer, UI Finish-Gate Reviewer | Existing Arctic tokens, workflow parity, responsive screenshots and accessibility evidence |
| Security | Identity & Access Engineer, Privacy Engineer | Server-side checks, synthetic persona/unit denial cases, least privilege, no sensitive public artifacts |
| Review | Code Reviewer, PDF Engine Architect | Behavioral tests, exact formula/exports parity where relevant, blockers explicit |
| Release | DevOps Automator, SRE | Existing CI, deployed SHA, monitoring and rollback, separate UAT |

Reviewed upstream definitions at the pinned commit: engineering-multi-agent-systems-architect.md, engineering-software-architect.md, engineering-data-engineer.md, engineering-identity-access-engineer.md, engineering-privacy-engineer.md, engineering-code-reviewer.md, engineering-devops-automator.md and design/design-ui-finish-gate-reviewer.md. Other role names are roster-based selections, not claims of reviewed individual prompts.

## Execution ledger (one row per deliverable)

Record ID (S/I/engine or issue), baseline SHA, accountable role, canonical sources, concrete symptom, reproduction, changed paths, acceptance cases, CI result, merge SHA, deployed SHA, independent review, UAT, blockers and next action. Do not put clinical data, secrets or detailed security exploit evidence in public issues, PRs or fixtures. Mark missing evidence NOT RUN; distinguish proposed, implemented, tested, merged, deployed and accepted. No acceptance percentage without a complete approved denominator and evidence for each item. A green CI check alone never proves a clinical or security gate.

## Priorities from current source baseline

- Issue #586 and Arctic Continuum audit: reconcile migration identity and effective SQL using read-only evidence, isolate staging, resolve latency with representative authorized fixtures, verify role/unit access. Do not replay migrations or restore records without validated source and authorization.
- Unified Intelligence: use docs/UNIFIED_INTELLIGENCE_DELIVERY.md as the relation ledger; verify each I001–I100 against source code and data, then update evidence. Preserve observed zero versus unavailable and do not invent episode identity, visit/discharge timestamp or published aggregates.
- Arctic Continuum: use docs/arctic-continuum/SCREEN_TRACEABILITY_V2.md; S104 remains a server-job gap, S110 and S135 are pilots, not full acceptance. No fake client job success. UI finish gate requires actual desktop/mobile evidence with keyboard, narrow viewport, loading/empty/error and access states.
- Public portal: only approved minimized aggregates or authorized certificate verification; do not infer publication consent or expose private identifiers.
- Release via feature branch and PR only, verify required CI and rollback before merge; check deployed SHA and mark production acceptance separately. Existing owner approval remains mandatory for sensitive data changes.

## First increment: patient-record analytics

Data Engineer / Code Reviewer perspectives: coverage helper previously allowed negative, fractional and nonfinite counts. Guard both counts using the existing safe nonnegative integer validator, retain valid zero and 100%, and reject undefined or inconsistent denominators. This is a narrow client-side integrity improvement, not a change to clinical formulas or RPC authorization. Unit regression cases cover malformed counts. Existing CI and runtime UAT remain separate evidence.
