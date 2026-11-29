/*
 * Agentuino - Agent Configuration
 * Copyright 2026 Monster Maker
 *
 * Licensed under the Apache License, Version 2.0
 *
 * Everything about the agents that can change without new code: command line
 * options, install commands, minimum versions, install locations, error patterns,
 * model suggestions and effort levels.
 * Shipped in config/agentConfigs.json; a newer copy from GitHub is stored in
 * ~/.agentuino/ only after the user agreed. Pure data (JSON), never executed.
 * A download may not bring in new programs, hosts or packages: what Agentuino
 * starts or shows as a command must use only the words of the shipped file
 * (paths in URLs may change). See checkPinned().
 * Pure Node, no VS Code API.
 */

"use strict";

const fs = require('fs');
const os = require('os');
const path = require('path');
const links = require('../utils/links');
const { fetchJson } = require('../utils/remoteFile');
const { IS_WINDOWS, writeFileAtomic } = require('./agentUtils');

// ===== CONSTANTS =====

// Format the code understands; files with another schema are ignored
const SUPPORTED_SCHEMA = 1;
const BUNDLED_FILE = path.join(__dirname, '..', '..', 'config', 'agentConfigs.json');
const USER_DIR = path.join(os.homedir(), '.agentuino');
const USER_FILE = path.join(USER_DIR, 'agentConfigs.json');
const REGEX_FLAGS = 'i';
const PERMISSION_MODES = ['bypassPermissions', 'acceptEdits', 'auto'];
const DEFAULT_PERMISSION = 'bypassPermissions';
const VERSION_PATTERN = /^(\d{4}-\d{2}-\d{2})(?:-(\d+))?$/;
const JSON_INDENT = 2;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;
// A plain program name: looked up in PATH, never a path to some other program
const COMMAND_PATTERN = /^[a-z][\w-]*$/;
// Model and effort values end up on the command line. Chats are files in the
// sketch folder and may come from someone else, so a value must never start
// with "-" and become an option of its own (e.g. a model "--auto").
const MODEL_PATTERN = /^\w[\w.:/@+-]*$/;
const MAX_MODEL_CHARS = 200;
const EFFORT_PATTERN = /^\w[\w.-]*$/;
const MAX_EFFORT_CHARS = 40;
// Output formats of the model list commands, parsed by modelCatalog.js
const MODELS_FORMATS = ['lines', 'codex-json', 'opencode-verbose'];
// Fields Agentuino runs or shows as a command or address
const PINNED_FIELDS = ['install.unix', 'install.windows', 'installUrl', 'updateHint', 'setupCommand', 'loginHint'];
// "https://host/path": only the host counts, the path may change
const URL_WORD = /^[a-z][\w+.-]*:\/\/([^/?#\s]+)/i;
// "@scope/name@latest" or "name@1.2.3": the version tag may change
const PACKAGE_VERSION = /^(@?[^@\s]+)@[\w.^~-]+$/;

// ===== STATE =====

let current = null;
// The shipped file: the trusted base for downloads
let bundledConfig = null;

// ===== VALIDATION =====

const isString = value => typeof value === 'string' && value.length > 0;
const isStringArray = value => Array.isArray(value) && value.every(isString);
const isOptional = (value, check) => value === undefined || check(value);

/**
 * Check a model name before it goes on the command line
 * @param {*} value - Model
 * @returns {boolean} Usable
 */
function isModel(value) {
    return typeof value === 'string' && value.length <= MAX_MODEL_CHARS && MODEL_PATTERN.test(value);
}

/**
 * Check an effort level before it goes on the command line
 * @param {*} value - Effort level
 * @returns {boolean} Usable
 */
function isEffort(value) {
    return typeof value === 'string' && value.length <= MAX_EFFORT_CHARS && EFFORT_PATTERN.test(value);
}

/**
 * Model list command: arguments for the agent and the output format
 * @param {Object} value - {args, format}
 * @returns {boolean} Valid
 */
function isModelsCommand(value) {
    return Boolean(value) && isStringArray(value.args) && MODELS_FORMATS.includes(value.format);
}

/**
 * Install locations must point to the agent's own command, not to any program
 * @param {Object} agent - Agent entry
 * @returns {boolean} Valid
 */
function hasValidCandidates(agent) {
    const lists = [agent.candidates?.unix, agent.candidates?.windows];
    if (!lists.every(isStringArray) || !isString(agent.command)) return false;
    const names = new Set([agent.command, `${agent.command}.exe`, `${agent.command}.cmd`]);
    return lists.flat().every(entry => names.has(entry.split(/[\\/]/).pop()));
}

/**
 * Check that a string is a valid regular expression
 * @param {string} value - Pattern
 * @returns {boolean} Valid
 */
function isRegex(value) {
    if (!isString(value)) return false;
    try {
        new RegExp(value, REGEX_FLAGS);
        return true;
    } catch {
        return false;
    }
}

/**
 * Check one agent entry
 * @param {Object} agent - Agent entry
 * @returns {string|null} Name of the first bad field, null if valid
 */
function checkAgent(agent) {
    if (!agent || typeof agent !== 'object') return 'entry';
    const args = agent.args || {};
    const checks = {
        name: isString(agent.name),
        command: isString(agent.command) && COMMAND_PATTERN.test(agent.command),
        versionArgs: isStringArray(agent.versionArgs),
        helpArgs: isOptional(agent.helpArgs, v => Array.isArray(v) && v.every(isStringArray)),
        installUrl: isString(agent.installUrl) && agent.installUrl.startsWith('https://'),
        install: isString(agent.install?.unix) && isString(agent.install?.windows),
        // Started in a terminal: always the agent itself, never another program
        setupCommand: isString(agent.setupCommand) && agent.setupCommand.split(' ')[0] === agent.command,
        loginHint: isString(agent.loginHint),
        candidates: hasValidCandidates(agent),
        'args.base': isStringArray(args.base),
        'args.instructions': isOptional(args.instructions, v => isStringArray(v) && v.includes('{file}')),
        'args.permissions': PERMISSION_MODES.every(mode => isStringArray(args.permissions?.[mode])),
        'args.model': isOptional(args.model, v => isStringArray(v) && v.includes('{model}')),
        'args.modelOnNewSession': isOptional(args.modelOnNewSession, v => typeof v === 'boolean'),
        'args.effort': isOptional(args.effort, v => isStringArray(v) && v.some(part => part.includes('{effort}'))),
        'args.resume': isStringArray(args.resume) && args.resume.includes('{session}'),
        'args.tail': isOptional(args.tail, isStringArray),
        sessionNotFound: isRegex(agent.sessionNotFound),
        authError: isOptional(agent.authError, isRegex),
        minVersion: isOptional(agent.minVersion, v => SEMVER_PATTERN.test(v)),
        updateHint: isOptional(agent.updateHint, isString),
        experimental: isOptional(agent.experimental, v => typeof v === 'boolean'),
        titleModel: isOptional(agent.titleModel, isString),
        models: isOptional(agent.models, v => Array.isArray(v) && v.every(isModel)),
        efforts: isOptional(agent.efforts, v => Array.isArray(v) && v.every(isEffort)),
        modelsCommand: isOptional(agent.modelsCommand, isModelsCommand)
    };
    return Object.keys(checks).find(key => !checks[key]) || null;
}

/**
 * Validate a complete configuration. Strict: one bad field rejects the file.
 * @param {Object} config - Parsed configuration
 * @param {string[]} requiredIds - Agents the code has adapters for
 * @returns {string|null} Error description, null if valid
 */
function validate(config, requiredIds) {
    if (!config || typeof config !== 'object') return 'not an object';
    if (config.schema !== SUPPORTED_SCHEMA) return `schema ${config.schema}`;
    if (!isString(config.version) || !VERSION_PATTERN.test(config.version)) return 'version';
    for (const id of requiredIds) {
        const bad = checkAgent(config.agents?.[id]);
        if (bad) return `${id}.${bad}`;
    }
    return null;
}

/**
 * Value of a dotted field name ("install.unix")
 * @param {Object} agent - Agent entry
 * @param {string} field - Field name
 * @returns {string} Value or ''
 */
function fieldValue(agent, field) {
    const value = field.split('.').reduce((obj, key) => obj?.[key], agent);
    return typeof value === 'string' ? value : '';
}

/**
 * Words of a command or address as they are compared: hosts instead of URLs,
 * packages without version tag
 * @param {string} text - Field value
 * @returns {string[]} Words
 */
function pinnedWords(text) {
    return text.split(/\s+/).filter(Boolean).map(word => {
        const url = word.match(URL_WORD);
        if (url) return url[1].toLowerCase();
        return word.replace(PACKAGE_VERSION, '$1');
    });
}

/**
 * Check that a configuration adds no new programs, hosts, packages or options
 * to the fields Agentuino runs or shows as commands. Each agent is compared
 * with the same agent of the base (the shipped file in the client, main in CI).
 * Agents the base does not know are not checked: no adapter runs them.
 * @param {Object} config - Configuration to check
 * @param {Object} base - Trusted configuration
 * @returns {string|null} "<agent>.<field>: <word>" of the first new word, null if fine
 */
function checkPinned(config, base) {
    for (const [id, trusted] of Object.entries(base?.agents || {})) {
        const agent = config?.agents?.[id];
        if (!agent) continue;
        if (agent.command !== trusted.command) return `${id}.command: ${agent.command}`;
        const known = new Set(PINNED_FIELDS.flatMap(field => pinnedWords(fieldValue(trusted, field))));
        for (const field of PINNED_FIELDS) {
            const word = pinnedWords(fieldValue(agent, field)).find(w => !known.has(w));
            if (word) return `${id}.${field}: ${word}`;
        }
    }
    return null;
}

/**
 * Compare configuration versions (YYYY-MM-DD with optional -N for several per day)
 * @param {string} a - Version
 * @param {string} b - Version
 * @returns {boolean} True if a is newer than b
 */
function isNewer(a, b) {
    const parse = v => {
        const match = String(v || '').match(VERSION_PATTERN);
        return match ? { date: match[1], count: parseInt(match[2] || '0', 10) } : { date: '', count: 0 };
    };
    const pa = parse(a);
    const pb = parse(b);
    if (pa.date !== pb.date) return pa.date > pb.date;
    return pa.count > pb.count;
}

// ===== LOADING =====

/**
 * Read and validate a configuration file
 * @param {string} file - Path
 * @param {string[]} requiredIds - Agents the code has adapters for
 * @returns {Object|null} Configuration or null
 */
function readFile(file, requiredIds) {
    try {
        const config = JSON.parse(fs.readFileSync(file, 'utf8'));
        return validate(config, requiredIds) ? null : config;
    } catch {
        return null;
    }
}

/**
 * Load the newest valid configuration: the stored download or the shipped file.
 * After an extension update the shipped file may be newer than the download.
 * @param {string[]} requiredIds - Agents the code has adapters for
 * @returns {Object} {config, source: 'bundled'|'downloaded'}
 */
function load(requiredIds) {
    const bundled = readFile(BUNDLED_FILE, requiredIds);
    bundledConfig = bundled;
    const stored = readFile(USER_FILE, requiredIds);
    // Only words the shipped file knows (a download stored by an older version included)
    const downloaded = stored && bundled && !checkPinned(stored, bundled) ? stored : null;
    if (downloaded && isNewer(downloaded.version, bundled.version)) {
        current = { config: downloaded, source: 'downloaded' };
    } else if (bundled) {
        current = { config: bundled, source: 'bundled' };
    } else {
        // Only possible with a damaged installation
        throw new Error(`Invalid agent configuration: ${BUNDLED_FILE}`);
    }
    return current;
}

/**
 * Get the configuration of one agent
 * @param {string} id - Agent ID
 * @returns {Object} Agent entry
 */
function getAgent(id) {
    if (!current) throw new Error('Agent configuration not loaded');
    return current.config.agents[id];
}

/**
 * Version and source of the active configuration (for the about page)
 * @returns {{version: string, source: string}|null} Info
 */
function getInfo() {
    return current ? { version: current.config.version, source: current.source } : null;
}

// ===== HELPERS FOR ADAPTERS =====

const regexCache = new Map();

/**
 * Compile a pattern from the configuration (cached)
 * @param {string} pattern - Pattern
 * @returns {RegExp|null} Regular expression
 */
function toRegex(pattern) {
    if (!pattern) return null;
    if (!regexCache.has(pattern)) regexCache.set(pattern, new RegExp(pattern, REGEX_FLAGS));
    return regexCache.get(pattern);
}

/**
 * Install locations with {home}, {appData} and {localAppData} filled in
 * @param {Object} agent - Agent entry
 * @param {boolean} windows - Windows paths
 * @returns {string[]} Paths
 */
function expandCandidates(agent, windows) {
    const home = os.homedir();
    const values = {
        home,
        appData: process.env.APPDATA || path.join(home, 'AppData', 'Roaming'),
        localAppData: process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
    };
    return (windows ? agent.candidates.windows : agent.candidates.unix)
        .map(entry => path.normalize(entry.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match)));
}

/**
 * Build the command line from the templates of an agent.
 * Order: base, instructions, permissions, model, effort, resume, tail.
 * A model or effort that does not look like one is left out, the agent
 * then uses its own default.
 * @param {Object} agent - Agent entry
 * @param {Object} options - {sessionId, model, effort, permissionMode, instructionsFile, runDir}
 * @returns {string[]} Arguments
 */
function buildArgs(agent, { sessionId, model, effort, permissionMode, instructionsFile, runDir }) {
    const values = { session: sessionId, model, effort, file: instructionsFile, runDir };
    const fill = template => template.map(part => part.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match));
    const { args } = agent;

    const result = fill(args.base);
    if (args.instructions && instructionsFile) result.push(...fill(args.instructions));
    result.push(...fill(args.permissions[permissionMode] || args.permissions[DEFAULT_PERMISSION]));
    if (args.model && isModel(model) && !(args.modelOnNewSession && sessionId)) result.push(...fill(args.model));
    if (args.effort && isEffort(effort)) result.push(...fill(args.effort));
    if (sessionId) result.push(...fill(args.resume));
    if (args.tail) result.push(...fill(args.tail));
    return result;
}

/**
 * Create an adapter: the code parts (output parser, title) come from the
 * adapter module, everything else is read from the active configuration
 * on every access, so an accepted update applies from the next run on.
 * @param {string} id - Agent ID (key in agentConfigs.json)
 * @param {Object} code - {pathSetting, modelSetting, needsRunDir, createParser, generateTitle}
 * @returns {Object} Adapter
 */
function defineAdapter(id, code) {
    return {
        id,
        ...code,
        get config() { return getAgent(id); },
        get name() { return this.config.name; },
        get experimental() { return Boolean(this.config.experimental); },
        get command() { return this.config.command; },
        get versionArgs() { return this.config.versionArgs; },
        get installUrl() { return this.config.installUrl; },
        get install() { return this.config.install; },
        get setupCommand() { return this.config.setupCommand; },
        get loginHint() { return this.config.loginHint; },
        get minVersion() { return this.config.minVersion || null; },
        get updateHint() { return this.config.updateHint || ''; },
        get titleModel() { return this.config.titleModel || null; },
        get models() { return this.config.models || []; },
        get efforts() { return this.config.args.effort ? this.config.efforts || [] : []; },
        get supportsEffort() { return Boolean(this.config.args.effort); },
        get modelOnNewSession() { return Boolean(this.config.args.modelOnNewSession); },
        get modelsCommand() { return this.config.modelsCommand || null; },
        get supportsInstructionsFile() { return Boolean(this.config.args.instructions); },
        get sessionNotFound() { return toRegex(this.config.sessionNotFound); },
        get authError() { return toRegex(this.config.authError); },
        candidates() { return expandCandidates(this.config, IS_WINDOWS); },
        buildArgs(options) { return buildArgs(this.config, options); }
    };
}

// ===== REMOTE =====

/**
 * Look for a newer valid configuration on GitHub
 * @param {string[]} requiredIds - Agents the code has adapters for
 * @param {string} skipped - Version the user chose to skip
 * @returns {Promise<Object|null>} Newer configuration or null
 */
async function findUpdate(requiredIds, skipped) {
    const remote = await fetchJson(links.RAW_AGENT_CONFIG_PATH);
    if (!remote || validate(remote, requiredIds)) return null;
    if (!bundledConfig || checkPinned(remote, bundledConfig)) return null;
    if (remote.version === skipped || !current || !isNewer(remote.version, current.config.version)) return null;
    return remote;
}

/**
 * Store a configuration the user agreed to and use it from now on
 * @param {Object} config - Validated configuration
 */
function apply(config) {
    fs.mkdirSync(USER_DIR, { recursive: true });
    writeFileAtomic(USER_FILE, JSON.stringify(config, null, JSON_INDENT) + '\n');
    current = { config, source: 'downloaded' };
}

module.exports = {
    USER_DIR,
    load,
    getInfo,
    validate,
    checkPinned,
    isNewer,
    isModel,
    isEffort,
    expandCandidates,
    buildArgs,
    defineAdapter,
    findUpdate,
    apply
};
