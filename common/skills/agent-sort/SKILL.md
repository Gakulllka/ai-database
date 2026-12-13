---
name: agent-sort
description: Build a repository-specific Database pack plan from code and workflow evidence. Use to prioritize recurring work as DAILY, retain other resources as LIBRARY, and choose which whole packs to add or keep.
license: MIT
---

# Agent Sort

Use this skill when a repo needs an evidence-backed choice of Database packs or a review of whether its current packs match its work.

## Gather evidence

1. Establish the project's current goal, stack, recurring work, and existing integrations. Start with manifests, imports, lockfiles, build and test commands, CI, and project instructions. Cite the file and the task it supports for each recurring need.
2. Read the Database catalog and candidate packs' `pack.json` files from one revision. Use `skills`, `mounts`, and `dependsOn` to see which skills, native roles, and resources each pack supplies. In an existing project, read `.database/state.json` to identify recorded packs and revisions. Use the actual project routes and files to check availability or local overrides.
3. Inventory the relevant candidates by pack and component. For an extensive review, split independent evidence passes when delegation is authorized and available. For example, inspect the stack and test workflow in one pass and candidate packs and existing project integrations in another. Merge the evidence, or run the same passes sequentially.

## Classify by use

- **DAILY** covers a demonstrated recurring project task. Cite both the project evidence and the matching component.
- **LIBRARY** covers occasional reference, lower priority items in a selected pack, and potentially useful components from unselected packs. Record whether the item is installed or available in the pinned Database source.

Use a compact evidence table. For example, a Godot project with routine headless smoke testing could produce these rows.

```text
Component                         | Priority | Project evidence and use
godot/skills/godot-testing        | DAILY    | project.godot identifies the stack and README.md requires a headless smoke test for gameplay changes
godot/skills/godot-networking     | LIBRARY  | Current single-player scope leaves networking as a future reference
```

These priorities guide when to consult a component. Codex skill routes make skills available for discovery. Consult the relevant instructions when the task calls for them.

## Recommend packs

Keep existing packs and propose the smallest set of additional packs that covers the demonstrated need. Account for `common` and dependencies, and list the additional pack resources that come with the selection. Setup installs each selected pack as a whole, so both Godot skills above come with `godot`. Packs outside the expanded selection retain their recorded revisions. For a one-off reference, use the relevant instructions from the pinned source when that suffices.

For each recommendation, list the packs to add or keep and the evidence behind that choice. If the current packs already cover the goal, recommend no pack change. Preserve project guidance, local skills and roles, and model settings.

For an authorized connection, addition, or repair, hand the project path, pinned revision, intended pack IDs, and any local overrides to `database-onboarding`. For a request to plan only, return the recommendation and the verification still needed. Use `skill-stocktake` to audit overlap or skill quality, and `strategic-compact` for broader context trimming.

## Verify and report

For a verified installation, use the onboarding check and inspect the files relevant to the demonstrated task. Skill bodies live under `.database/library/<pack>/skills/`. Project routes live under `.agents/skills/` and native roles under `.codex/agents/`. Follow the effective skill route. If a local route was kept, report the local instructions the project uses. Confirm the prior packs and their recorded revisions. Report verification gaps for recommendations or checks that have not run.

Return the result in this order.

```text
STACK
- project goal, recurring tasks, and evidence

DAILY
- components for recurring use, with evidence

LIBRARY
- reference components and where to find them

INSTALL PLAN
- keep or add whole packs, with dependencies and relevant bundled resources

VERIFICATION
- checks run, local overrides, and outstanding checks
```
