# Changelog

## 1.3.1

Copilot CLI, agent configurations that keep themselves up to date safely.

- GitHub Copilot CLI as sixth agent, experimental (copilot --output-format json,
  checked against 1.0.117). No effort levels: Copilot has no option for them
- New agent configurations are looked for at startup and then once a day,
  the IDE often stays open for days
- An agent that rejects a command line option (unknown option, flag or
  subcommand) gets its own error message, and a newer agent configuration is
  offered right away, even one the user skipped before
- Settings menu: "Check for updates" instead of "Check for updates at startup"
- Notice about a new agent configuration no longer lists the agents (OpenCode
  was missing)
- A downloaded agent configuration may not bring in new programs, hosts or
  packages in the commands Agentuino runs or shows (install, login, update,
  guide address); only paths in URLs and version tags may change. Otherwise it
  is ignored. The login command must start with the agent itself
- CI: safety check of a changed agentConfigs.json against main before any
  install command runs; Dependabot keeps the workflow actions up to date

## 1.3.0

Changes view, project list, library docs, settings menu, chat comfort.
Includes the internal version 1.2.1.

- Changes line after every task that changed code: changed, new and deleted
  files; a click opens the IDE's diff editor (before the task / now, read-only
  old side from the snapshot). Only the last task is clickable, like reset
- Project list (📁): Agentuino projects of the sketchbook, also in subfolders,
  last used first. A click opens one in a new IDE window (vscode.openFolder),
  @ inserts a mention into the input
- AGENTS.md: change files only in the sketch, read libraries at any time and
  other sketches when the user refers to them; sketchbook path from arduino-cli
  (directories.user)
- AGENTS.md: section "Libraries used" with version and folder of the installed
  libraries the sketch includes (root and src/, board package libraries left
  out); rule to read headers, README and examples before using an unknown library
- Settings submenu under ⚙: language, compile check, agent permissions, Git,
  update check, program paths. Each entry shows its value
- Program paths: the path actually used per agent and arduino-cli, file dialog or
  automatic detection, the chosen file is checked at once (version, minimum version)
- New setting agentuino.gitignoreAll (default on): agentuino/.gitignore ignores
  the whole folder; only Agentuino's own defaults are rewritten, never a file
  the user edited
- Update check reads installer/version.json, written only by the release build,
  so main may carry a newer package.json
- Chat: follows new entries only while at the end, ↓ button otherwise; activity
  lines fold into one line with the latest step (open while the agent works);
  running time in the working line; chats can be renamed (✎ in the chat list)
- "Agent not found" points to Settings → Program paths
- Board and port come from the Arduino IDE itself (built-in vscode-arduino-api):
  every IDE window has its own board, a board change arrives at once. Before, the
  newest board in the shared IDE log won, even if another window had selected it
- The IDE log is only read without that API (e.g. VS Code), sketch.yaml fills in
  what the IDE does not report
- A failed compile check is not repeated after every message: only when the code,
  the board or an installed library may have changed. Before, a question after a
  failed check started a new check and a repair run

## 1.2.0

Model and effort per chat.

- Chat: model and effort per chat, next to the attach button. The model is a free
  field with suggestions, a new chat starts with the choice of the last one
- Suggestions come from the agents where they can list their models (codex debug
  models, opencode models --verbose, agy models), otherwise from agentConfigs.json
- Effort levels per model where the agent reports them (Codex, OpenCode), otherwise
  the fixed list from agentConfigs.json; hidden for agents without an effort option
  (Mistral Vibe, Antigravity CLI)
- A level the model does not offer is left out, models and levels that look like
  options ("-...") never reach the command line
- Mistral Vibe keeps the model of a running session: the chat says so
- The model settings are now the default for new chats
- Check agent configs: effort option, effort levels against the help text where it
  lists them, model list commands

## 1.1.0

Adjustments to ArduDebug 1.8.8-5.

- agentuino-debug attaches to the bridge like a Serial Monitor (ATTACH handoff):
  the Serial output arrives even with the IDE's Serial Monitor open
- agentuino-debug reports the Serial output up to the stop only, not the random
  rest read after detaching
- agentuino-debug --send TEXT [--no-newline]: input for Serial.read() during the run
- agentuino-debug retries once after "no answer from the board" (a Leonardo can
  still be restarting after the previous session)
- agentuino-debug warns if the ArduDebug package is older than 1.8.8-5
- agentuino-serial reads during a debug session through the ArduDebug monitor
- agentuino-serial --no-newline: send without the newline (single characters)
- Both tools: --help, unknown options are reported instead of ignored
- Debug builds no longer count as unreadable: agent rules and hints updated,
  --restore only when the user asks for it
- New agent rules: breakpoint right after a waiting loop, input via --send
- Chat: the output of shell commands folds out under their activity line
  (all four agents; live only, not stored in the chat files)
- Antigravity CLI is no longer experimental
- OpenCode as fifth agent (opencode run --format json, checked against
  1.18.32): many providers, local models via Ollama (agentuino.opencodeModel = ollama/<model>)
- Login errors: "Log in in a terminal" opens the system terminal with the agent's
  login command (also on the setup card); expired and revoked logins of Claude Code,
  Codex and Antigravity are recognized
- compareVersions treats "-" as a separator (1.8.8-5 is newer than 1.8.8)

## 1.0.0

First stable version, tested on Linux and Windows.

- New semantic anchor "Upload automatically" (off by default): the agent uploads
  after every change that compiles, also after an automatic repair
- uninstall.json for the Extension Manager
- Workflows use actions/checkout and actions/setup-node v5 (Node 24)

## 0.9.0

- Antigravity CLI (agy) as fourth agent, experimental: free with a Google account
  (weekly limits). Prompt via streaming JSON input, AGENTS.md goes into the prompt.
- Install locations in agentConfigs.json may use {localAppData} (Windows)
- check-agent-configs.js also reads help texts printed to stderr
- French, Spanish and Italian
- Timeout message names the agent in general (was always "Claude Code")
- Antigravity: file names in the tool activity (read_file uses {Path})
- Windows: arguments are quoted when an agent runs through the shell
  (paths with spaces, e.g. in the user name, no longer fall apart)
- Webview messages: chat IDs are checked, only https links are opened
- agentConfigs.json: command and install locations must name the agent itself
- Uninstalling also removes the own semantic anchors and the debug builds
- Cleanup: one helper each for downloads, atomic files, errors and versions;
  unused exports and texts removed

## 0.8.0

- agentuino-debug: with ArduDebug installed, the agent stops the program on the board at a
  line and reads variables (`--break`, `--print`, `--locals`, `--hits`, `--pause`), including
  the Serial output during the run. It builds the debug build itself with the ArduDebug
  variant of the selected board, so "Arduino AVR Boards" sketches work too. Uploads only
  after the user agreed (`--upload`); `--restore` brings the normal build back.
  Uses bridge and avr-gdb from the ArduDebug package; nothing to install, builds go to the
  temp folder (not into synced sketchbooks)
- AGENTS.md explains it when ArduDebug is installed, with rules for uploads, hardware that
  stops at a breakpoint and cleaning up afterwards
- Rule blocks renamed to semantic anchors, the better known term (as in AI.duino)

## 0.7.0

- Rule blocks (⚙ → ⚓ Rule blocks): code rules switched on per sketch with a click,
  written into the automatic section of AGENTS.md. Basics, advanced (collapsed),
  way of working and custom blocks you create, edit and delete yourself.
  New sketches start with the default selection; "Save as default for new sketches"
  and "Apply defaults" on the page. Without an open sketch the page edits the defaults.
- Custom blocks and defaults are stored in ~/.agentuino/rules.json
  (removed by Uninstall like the rest of ~/.agentuino)

## 0.6.0

- First public beta on GitHub (github.com/NikolaiRadke/Agentuino)
- Releases with VSIX and installer zip; the update notice opens the latest release

## 0.5.2

- Test command for IDE serial monitor commands removed (the IDE only offers a toggle,
  closing the monitor automatically is not reliable)
- agentuino-serial: long output keeps start and end; no more claim that the board was
  reset (the sketch keeps running, the first line may be incomplete); hint that the
  IDE's Serial Monitor can hold the port after an upload
- AGENTS.md: read the serial output only with agentuino-serial (Claude used cat,
  stty and pyserial instead)

## 0.5.1

- agentuino-serial: the agent reads the serial output of the board for a fixed time
  (`agentuino-serial --seconds 10 --baud 9600`, optional `--port`, `--send`).
  Runs with the IDE's own Node runtime, nothing to install. Clear messages for a busy
  port (Serial Monitor or debug session), no port and unreadable output.
- AGENTS.md explains it, including that a debug build (ArduDebug) only shows garbage

## 0.5.0

- Agent configuration in config/agentConfigs.json: command line options, install
  commands, minimum versions, install locations and error patterns of all agents.
  A newer version on GitHub is offered at startup and stored only after the user
  agreed ("Apply", "Later", "Skip this version"); pure JSON, strictly validated,
  applies from the next task on without restart. The about page shows its version.
- scripts/check-agent-configs.js checks the file against the installed CLIs
  (every option must appear in their help) before it is published
- Uninstall also removes the downloaded configuration (~/.agentuino)

## 0.4.5

- Successful compile check: one grey line in the chat (✅ · Flash · RAM), the full
  compiler output goes to the "Agentuino" channel of the output panel
- Errors and RAM warnings stay a card, now headed "Check by Agentuino"
- The agent learns the result of the check with the next message, so it does not
  compile again for nothing
- After a reset the agent is asked to check its entries in memory.md

## 0.4.4

- ↶ stays at the last message that changed code: questions in between no longer
  replace the saved state
- Missing library: no automatic repair round (installing needs the user's ok), a hint says
  how to let the agent install it instead
- After a failed check the next run is always checked, even without code changes
  (e.g. after installing a library)
- Fatal compiler errors are shown (a missing library showed only "compilation terminated.")
- Flash and RAM percentages are truncated like in the IDE output (832 of 32256 bytes = 2 %, not 3 %)

## 0.4.3

- Compile check after every agent run that changed code: ✅ with flash and RAM bars
  (warning above 75 % RAM) or ❌ with the first errors
- Agentic loop like AI.duino: on errors the agent gets the compiler output and tries again,
  up to 3 runs per task; stops early when a run changes no code. Afterwards
  "Let the agent fix it" starts another round by hand
- Setting agentuino.compileCheck (default on); Stop also ends a running compile

## 0.4.2

- Separate About page (⚙ menu) with logo, quick start, agent status with guides,
  technical details with "Copy info", license, links and support (Ko-fi, GitHub Sponsors)
- The about card in the chat is gone

## 0.4.1

- Uninstall confirmation explains how to remove the project folders by hand
- New logo; chat accent color matches it; unused sidebar icon removed

## 0.4.0

- Welcome card when no agent is installed: install and login commands per agent, "Check again"
- Update check at startup (setting agentuino.checkForUpdates), "Skip this version"
- Uninstall from the ⚙ menu; project folders in the sketches are kept
- Installer scripts for Linux, macOS and Windows
- Input history: ↑/↓ recalls the last 5 messages
- arduino-cli is put into the agent's PATH, AGENTS.md uses the plain command name:
  works the same in Bash, PowerShell and CMD
- Shorter command lines in the chat (no long paths or --config-file)
- Rule: install libraries or board packages only after asking
- Codex CLI marked as experimental

## 0.3.1

- Error messages name the agent that failed (was always "Claude Code")
- Mistral Vibe older than 3.0 is detected: clear update hint instead of a usage error;
  in automatic mode an outdated agent is skipped
- Agent selection shows outdated agents as "too old"

## 0.3.0

- Agent adapters: Claude Code, Codex CLI and Mistral Vibe behind one interface
- New setting "agentuino.agent" (auto, claudecode, codex, vibe); each chat keeps its agent
- Agents without an instructions file option get AGENTS.md in the prompt
  (at session start and when it changed)
- About card lists all agents with version; versions shortened to the number
- Clear messages when an agent is missing or not logged in
- Choose the agent in the ⚙ menu or by clicking the agent name in a new chat
- Agents installed via npm with nvm or Volta are found; their folder is put in front of
  PATH, so they start even when the IDE was launched from the desktop

## 0.2.1

- One snapshot per sketch before every agent run; ↶ at the last task restores it,
  including files the agent created or deleted. The agent is told about the reset.
- About card (⚙ menu) with version, detected tools and "Copy info" for bug reports

## 0.2.0

- Several chats per sketch, each with its own agent session; nothing is deleted by "New"
- Readable chat protocols in agentuino/chats/, agents search them for earlier conversations
- Chat titles generated with the smallest model, first sentence as provisional title
- Chat header with chat list, new chat and settings menu; sidebar removed
- Agent runs keep the code column focused (approach from AI.duino), no stray editor columns

## 0.1.3

- Chat opens in a fixed second column and stays where the user puts it
- Sketch root stays clean: AGENTS.md moved to agentuino/, CLAUDE.md removed
- Claude Code receives AGENTS.md via --append-system-prompt-file
- Project instructions open next to the code, not in the chat column

## 0.1.2

- The agent never uploads on its own: the rule is now always part of AGENTS.md
- Serial port detected via `arduino-cli board list` (exactly one USB port), otherwise the agent looks it up
- arduino-cli runs with the IDE's config file (same sketchbook, libraries and cores)
- arduino-cli update notice disabled for the agent

## 0.1.1

- Copy and paste in the chat: context menu, Ctrl+C/X/V, copy buttons for answers and code blocks
- Board detection scans all IDE logs and keeps the newest entry
- Clear message when Claude Code is not logged in

## 0.1.0

- Initial skeleton
- Chat panel driving Claude Code (`claude -p`, stream-json) in the sketch folder
- Session resume per sketch, automatic retry when a session is gone
- Stop button ends the whole process tree
- Project folder per sketch: AGENTS.md, CLAUDE.md, knowledge, attachments, memory
- Board detection from IDE logs and sketch.yaml, bundled arduino-cli detection
- German and English locales
