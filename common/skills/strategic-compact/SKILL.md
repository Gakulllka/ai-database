---
name: strategic-compact
description: Choose a phase boundary for context compaction and recover unfinished work afterward in Codex or Claude Code. Use when a long session is under context pressure or resumes after compaction.
license: MIT
---

# Strategic Compact Skill

## Choose a boundary

When context is tight, prefer the end of research, the point after a plan is written, the end of a verified milestone, or the transition to an unrelated task. When context is sufficient and the next step depends on details from the current phase, continue in the same context.

## Codex

Before a planned compaction, use an existing task artifact or an authorized local file to record the latest user constraints, decisions already verified, evidence paths, and the next unfinished action. Include any running job or session ID and its last known status. Record pending approvals or actions with an uncertain outcome. Use the host's manual compaction control when it is available.

After compaction, reconcile the checkpoint with the latest user instructions and live state. Check a running job by its existing ID before restarting it. Read back the target of an uncertain external write before retrying. Keep any pending approval open until the user grants it. If the checkpoint is missing, recover the current constraints and unfinished step from available task artifacts and the latest user instructions.

The optional [Codex lifecycle hook](https://github.com/Gakulllka/ai-database/blob/database/common/hooks/README.md) displays a [recovery reminder](https://github.com/Gakulllka/ai-database/blob/database/common/hooks/codex-compaction-recovery.json) after a `compact` session start.

## Claude Code

Save the plan and the next action in a local task artifact you can reread. If your installation supports a summary with `/compact`, use it to identify the next action.

The optional legacy suggestion hook requires a separately obtained and verified `suggest-compact.js` compatible with your Claude Code installation. The older helper combined context usage and tool-call count. Consult the installed helper for supported options and defaults. [Historical source and settings](references/source-variants/SKILL.source.md)

For an authorized setup, confirm that your installation supports the following events and matchers. Merge the entries into the existing hooks in `~/.claude/settings.json`, using the actual path to the verified script.

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit",
        "hooks": [{ "type": "command", "command": "node \"<absolute path to verified suggest-compact.js>\"" }]
      },
      {
        "matcher": "Write",
        "hooks": [{ "type": "command", "command": "node \"<absolute path to verified suggest-compact.js>\"" }]
      }
    ]
  }
}
```
