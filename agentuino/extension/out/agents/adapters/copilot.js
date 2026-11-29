/*
 * Agentuino - GitHub Copilot CLI Adapter
 * Copyright 2026 Monster Maker
 *
 * Licensed under the Apache License, Version 2.0
 *
 * copilot --output-format json --no-ask-user [--resume <id>] [--model <model>],
 * prompt via stdin. Output is JSONL with the session events of the Copilot SDK
 * (checked against copilot 1.0.117): session.start carries the session ID,
 * assistant.message the text, tool.execution_start/_complete the tools (for bash
 * with exit code), session.error errors and a last "result" line the exit code.
 * Deltas (message, reasoning, tool call) are skipped, the complete events follow.
 * Copilot bills premium requests, not dollars, so there is no cost.
 * Copilot has no option for an instructions file, so Agentuino puts AGENTS.md
 * into the prompt.
 * Command line options and install data: config/agentConfigs.json
 */

"use strict";

const { describeToolInput } = require('../agentUtils');
const { defineAdapter } = require('../agentConfig');

// ===== CONSTANTS =====

// Copilot tool names mapped to Agentuino tool labels
const TOOL_NAMES = {
    bash: 'Bash',
    powershell: 'Bash',
    view: 'Read',
    create: 'Write',
    edit: 'Edit',
    str_replace: 'Edit',
    apply_patch: 'Edit',
    glob: 'Glob',
    grep: 'Grep',
    web_fetch: 'WebFetch',
    update_todo: 'TodoWrite'
};

// First file of an apply_patch call: "*** Add File: /path/test.txt"
const PATCH_FILE = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/m;

// ===== ADAPTER =====

/**
 * Tool input in the form describeToolInput reads. apply_patch gets the
 * patch as plain text instead of an object.
 * @param {*} input - Tool arguments
 * @returns {Object|null} Input
 */
function normalizeInput(input) {
    if (typeof input === 'string') {
        const match = input.match(PATCH_FILE);
        return match ? { file_path: match[1].trim() } : null;
    }
    return input;
}

/**
 * Create a parser for one run
 * @param {Object} context - {cwd, sessionId}
 * @returns {Object} Parser with onEvent() and finish()
 */
function createParser({ cwd, sessionId }) {
    // IDs of shell calls whose output is still to come
    const shellCalls = new Set();
    let seen = false;
    let error = null;
    let resultExit = null;

    const parser = {
        sessionId,

        onEvent(event) {
            seen = true;
            const data = event.data || {};

            switch (event.type) {
                case 'session.start':
                    if (!data.sessionId) return [];
                    parser.sessionId = data.sessionId;
                    return [{ type: 'init', sessionId: data.sessionId }];

                case 'assistant.message':
                    // Skip subagent chatter, the main conversation carries the answer
                    if (data.parentToolCallId || !data.content?.trim()) return [];
                    return [{ type: 'text', text: data.content }];

                case 'tool.execution_start': {
                    if (data.parentToolCallId) return [];
                    const name = TOOL_NAMES[data.toolName] || data.toolName || '';
                    // Only shell calls get an id: their output can be shown under the line
                    const id = name === 'Bash' && data.toolCallId ? data.toolCallId : undefined;
                    if (id) shellCalls.add(id);
                    return [{ type: 'tool', name, detail: describeToolInput(normalizeInput(data.arguments), cwd), ...(id && { id }) }];
                }

                case 'tool.execution_complete': {
                    if (!shellCalls.delete(data.toolCallId)) return [];
                    const exit = data.shellExecution?.exitCode;
                    return [{
                        type: 'toolOutput',
                        id: data.toolCallId,
                        output: data.result?.content ?? data.error?.message ?? '',
                        failed: data.success === false || (typeof exit === 'number' && exit !== 0)
                    }];
                }

                case 'session.error':
                    error = data.message || data.errorType || 'Unknown error';
                    return [];

                case 'result':
                    if (event.sessionId) parser.sessionId = event.sessionId;
                    if (typeof event.exitCode === 'number') resultExit = event.exitCode;
                    return [];

                default:
                    return [];
            }
        },

        finish({ exitCode }) {
            // No output at all (e.g. unknown session on stderr): the runner decides
            if (!seen) return null;
            const code = resultExit ?? exitCode;
            const isError = Boolean(error) || code !== 0;
            return {
                sessionId: parser.sessionId,
                result: error || (isError ? `Exit code ${code}` : ''),
                isError,
                errorType: isError && adapter.authError?.test(error || '') ? 'auth' : null,
                costUsd: null
            };
        }
    };
    return parser;
}

const adapter = defineAdapter('copilot', {
    pathSetting: 'copilotPath',
    modelSetting: 'copilotModel',
    needsRunDir: false,
    createParser,
    generateTitle: null
});

module.exports = adapter;
