#!/usr/bin/env node
/*
 * Agentuino - Safety check for a changed agentConfigs.json
 * Copyright 2026 Monster Maker
 *
 * Licensed under the Apache License, Version 2.0
 *
 * Changes to agentConfigs.json are merged without a human when the checks are
 * green. This check decides what still needs one, by comparing the file with
 * the one on main:
 * - new programs, hosts or packages in fields Agentuino runs or shows as a
 *   command (same rule as the client, agentConfig.checkPinned)
 * - new risky options in args (bypass, sandbox, permission and so on)
 * - a changed schema
 * Runs before the agents are installed, so a bad install command never runs.
 *
 * Usage: node .github/scripts/check-config-safety.js <config on main> [changed config]
 * Exit code 1 and "Needs a human review" when something needs a human.
 */

"use strict";

const fs = require('fs');
const path = require('path');

const EXTENSION_DIR = path.join(__dirname, '..', '..', 'agentuino', 'extension');
const agentConfig = require(path.join(EXTENSION_DIR, 'out', 'agents', 'agentConfig'));

// Parts of options that change what the agent may do on the computer
const RISKY_OPTION = /danger|bypass|sandbox|permission|approv|allow|yolo|trust|exec|shell|config|env|auto/i;

/**
 * Read a JSON file
 * @param {string} file - Path
 * @returns {Object} Parsed content
 */
function readJson(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/**
 * All words of an agent's command line templates
 * @param {Object} agent - Agent entry
 * @returns {Set<string>} Words
 */
function argWords(agent) {
    const collect = value => (Array.isArray(value) ? value.flatMap(collect)
        : value && typeof value === 'object' ? Object.values(value).flatMap(collect)
            : typeof value === 'string' ? [value] : []);
    return new Set(collect(agent?.args || {}));
}

/**
 * Compare the changed file with main
 * @param {Object} config - Changed configuration
 * @param {Object} base - Configuration on main
 * @returns {string[]} Findings that need a human
 */
function findProblems(config, base) {
    const problems = [];
    if (config.schema !== base.schema) problems.push(`schema changed: ${base.schema} → ${config.schema}`);

    const pinned = agentConfig.checkPinned(config, base);
    if (pinned) problems.push(`new program, host or package: ${pinned}`);

    for (const [id, agent] of Object.entries(config.agents || {})) {
        const known = argWords(base.agents?.[id]);
        for (const word of argWords(agent)) {
            if (!known.has(word) && RISKY_OPTION.test(word)) problems.push(`${id}.args: new risky part "${word}"`);
        }
        if (!base.agents?.[id]) problems.push(`${id}: new agent (needs an adapter and a release anyway)`);
    }
    return problems;
}

function main() {
    const [baseFile, changedFile] = process.argv.slice(2);
    if (!baseFile) {
        console.error('Usage: check-config-safety.js <config on main> [changed config]');
        process.exit(2);
    }
    const base = readJson(baseFile);
    const config = readJson(changedFile || path.join(EXTENSION_DIR, 'config', 'agentConfigs.json'));
    const problems = findProblems(config, base);
    if (problems.length === 0) {
        console.log('✓ Safe: no new programs, hosts, packages or risky options');
        return;
    }
    console.log('✗ Needs a human review:');
    for (const problem of problems) console.log(`  - ${problem}`);
    process.exit(1);
}

if (require.main === module) main();

module.exports = { findProblems };
