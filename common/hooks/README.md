# Codex lifecycle hooks

Database ships one standalone lifecycle-hook set for Codex. Review its installation plan from the repository root.

```sh
node common/hooks/install.js --dry-run
node common/hooks/install.js
```

The installer uses `CODEX_HOME` or the default user configuration directory. Pass `--home` with an absolute directory to select another Codex installation. It merges the Database entries into `hooks.json` and copies the local dispatcher. Existing unrelated user entries stay in place. Restart or open a new Codex session, then review and trust the definitions in `/hooks`.

| When | What Database checks |
| --- | --- |
| After context compaction | Reminds Codex to resume the next unfinished step and check running work before retrying. |
| Before a shell command | Reminds Codex to check the target and scope of potentially destructive Git operations. |
| Before applying a patch | Flags added lines that resemble credentials or private keys. |
| After applying a patch | Flags apparent conflict markers or debug statements added by the patch. |
| After a shell command | Flags a failed verification exit or a supported test summary that reports failures. Direct research runners under `experiments/<id>/` include PowerShell `reproduce.ps1` with optional `-Verify`, Python `experiment.py` and `run.py` with optional `--verify` or `--write-catalog`, and Node.js `experiment.mjs` and `run.cjs` with optional `--verify` or `--verify-sources`. For Python, an optional `--engine path/to/Godot.exe` goes before the final flag. Direct Python and Node.js runs can redirect to the same cycle's `results.json` or `results.md`. |

On Windows the standalone commands use the default PowerShell shell. The checks give advisory messages for supported native tool events. The verification hook uses a reported exit code or a recognized test summary (Node, pytest, Rust or Go). For direct Godot script commands it also flags an explicit script diagnostic even if a bounded run exits with code zero. Godot 4.7.2 reproduced this when a SceneTree script raised a runtime error under [--quit-after](https://docs.godotengine.org/en/4.7/tutorials/editor/command_line_tutorial.html). Codex approvals and project permissions still apply. The [compaction recovery definition](codex-compaction-recovery.json) is included by the standalone installer.

Database supplies lifecycle registrations only for Codex. Git hooks and scripts bundled as explicit skill examples remain separate.
