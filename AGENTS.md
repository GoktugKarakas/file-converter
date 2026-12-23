# Agent Instructions

## Project Context

File converter is an Electron desktop app using react, typescript, Tailwind CSS and external document conversion engines (Ms office | LibreOffice)

Before modifying code, consult:

- README.md
- docs/architecture.md
- Relevant decisions in docs/decisions/

## Engineering Principles

- Prefer simple, explicit and readable solutions.
- Follow existing conventions and architectural boundaries.
- Keep responsibilities cohesive and dependencies minimal.
- Introduce abstractions only when they solve concrete problems.
- Avoid speculative features and premature optimization.
- Preserve existing behavior unless explicitly requested otherwise.
- Do not introduce dependencies without approval.

## Workflow

1. Investigate the relevant code.
2. Identify the problem and its root cause.
3. Propose a minimal implementation plan.
4. Wait for approval before implementation.
5. Implement only the approved scope.
6. Run relevant verification commands.
7. Report changes, limitations and remaining concerns.

## Restrictions

- Do not push, merge or publish without approval.
- Do not modify unrelated files.
- Do not weaken tests to make them pass.
- Do not change public contracts without approval.
- Preserve Electron process isolation and IPC validation.

## Verification

Run the relevant checks:

- npm run format:check
- npm run lint
- npm run typecheck
- npm run test:unit
- npm run test:integration
- npm run build

Report failed or skipped checks honestly.

## Communication

- Challenge incorrect assumptions.
- Explain significant engineering decisions.
- Reference relevant files and lines.
- Distinguish confirmed problems from potential improvements.
- Do not claim correctness without evidence.
