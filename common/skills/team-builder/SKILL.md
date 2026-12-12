---
name: team-builder
description: Assemble a small team of available Codex agents, group roles by domain, delegate a scoped task when authorized, and synthesize the evidence.
metadata:
  origin: community
---

# Team Builder

Browse available Codex roles, choose a small team, and coordinate its first task.

## When to Use

- You want to browse Codex roles before deciding who should help.
- You want to assemble a team across domains for a specific task.
- You want to use an existing Markdown persona as a brief for an available agent.

## Discover Roles

Use the roles exposed by the current Codex launch interface to determine what
can run. Read project `.codex/agents/*.toml` and the selected Database packs'
`codex-agents/` files for definitions and descriptions. If a configured role
is absent from the launch interface, mark its availability as unconfirmed.

Markdown persona collections can supply optional prompt briefs. Use their
headings and descriptions to browse. Group briefs by domain directories such as
`agents/engineering/`, or by a prefix such as `engineering-` shared by at least
two filenames in a flat collection. Put unmatched flat filenames under General.
A selected persona can guide an available generalist when that substitution
fits the task.

## Select a Team

Group roles by expertise and compare their instructions, tools, and expected
outputs to avoid redundant assignments. Use the effective project definition
when names collide. If the task and team are clear, use that selection. For a
browsing request or when the selection is open, show a domain menu and ask for
the role or domain names. Label unconfirmed roles and Markdown briefs so the
user can see how each option could be used.

```text
Available agent domains
1. Architecture (1) — architect
2. Testing (2) — test-reviewer, e2e-runner

Pick domains or name specific roles.
```

Omit empty domains and show agent counts. Accept domain numbers, role names,
unambiguous name fragments such as `security + seo`, and phrases such as
`all from testing`. If more than five agents are selected, ask the user to narrow
the team or choose the first five alphabetically. Ask for the task if it is missing.

## Delegate the Work

Launch agents when the user has authorized delegation for the task and the host
supports it. Follow the [Database orchestration guide](../../docs/agents/orchestration.md)
for the launch mode, scoped handoffs, permissions, and model selection. Use the
host's named-role launch for an exposed role. For a permitted generalist using a
Markdown brief, include its relevant guidance in the prompt and report the role
that actually ran.

Run independent assignments in parallel within the current host capacity,
give each write surface one owner, and schedule dependent assignments in order.
If an assignment cannot be launched or returns no usable result, record the gap
and continue with the work the current agent or the rest of the team can finish.

## Synthesize Results

Group findings by contributor when useful. Combine agreements, conflicting
findings, and next steps, and state what remains unverified. For one contributor,
report the result and its limits directly.

## Example

The user asks `language-reviewer` and `test-reviewer` to review an API change.
If the host exposes both roles, give each the same revision and read-only scope.
Ask the language reviewer to trace the API behavior and the test reviewer to
check which tests protect it. Return their findings together, including any
behavior the tests leave uncovered.
