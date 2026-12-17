import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { sessionsDb } from '../../../../modules/database/index.js';
import { resolveClaudeCodeExecutablePath } from '../../../../shared/claude-cli-path.js';
import { buildDefaultProviderCurrentActiveModel, isPlaceholderProviderModel, stripAnsiSequences, } from '../../../../shared/utils.js';
/**
 * Ultracode is not one of the SDK's reasoning-effort levels. Selecting it runs the turn at
 * `xhigh` effort with standing dynamic-workflow orchestration, which the Claude runtime
 * translates into the session-scoped `ultracode` setting. It is therefore only offered on
 * models this catalog already marks as xhigh-capable.
 */
export const CLAUDE_ULTRACODE_EFFORT = 'ultracode';
const ULTRACODE_EFFORT_OPTION = {
    value: CLAUDE_ULTRACODE_EFFORT,
    description: 'Highest effort plus standing workflow orchestration.',
};
export const CLAUDE_PREDEFINED_MODELS = {
    OPTIONS: [
        {
            value: 'default',
            label: 'Default (recommended)',
            description: 'Use the recommended model for your Claude account and deployment.',
            effort: {
                default: 'high',
                values: [
                    { value: 'low' },
                    { value: 'medium' },
                    { value: 'high' },
                    { value: 'max' },
                ],
            },
        },
        {
            value: 'best',
            label: 'Best available',
            description: 'Use Fable 5 when available, otherwise the latest Opus model.',
            effort: {
                default: 'high',
                values: [
                    { value: 'low' },
                    { value: 'medium' },
                    { value: 'high' },
                    { value: 'xhigh' },
                    { value: 'max' },
                    ULTRACODE_EFFORT_OPTION,
                ],
            },
        },
        {
            value: 'fable',
            label: 'Fable 5',
            description: 'Most capable Claude model for the hardest, longest-running tasks.',
            effort: {
                default: 'high',
                values: [
                    { value: 'low' },
                    { value: 'medium' },
                    { value: 'high' },
                    { value: 'xhigh' },
                    { value: 'max' },
                    ULTRACODE_EFFORT_OPTION,
                ],
            },
        },
        {
            value: 'sonnet',
            label: 'Sonnet',
            description: 'Latest Sonnet model for everyday coding tasks.',
            effort: {
                default: 'high',
                values: [
                    { value: 'low' },
                    { value: 'medium' },
                    { value: 'high' },
                    { value: 'xhigh' },
                    { value: 'max' },
                    ULTRACODE_EFFORT_OPTION,
                ],
            },
        },
        {
            value: 'sonnet[1m]',
            label: 'Sonnet (1M context)',
            description: 'Latest Sonnet model with a 1M context window.',
            effort: {
                default: 'high',
                values: [
                    { value: 'low' },
                    { value: 'medium' },
                    { value: 'high' },
                    { value: 'xhigh' },
                    { value: 'max' },
                    ULTRACODE_EFFORT_OPTION,
                ],
            },
        },
        {
            value: 'opus',
            label: 'Opus',
            description: 'Latest Opus model for complex reasoning and coding tasks.',
            effort: {
                default: 'high',
                values: [
                    { value: 'low' },
                    { value: 'medium' },
                    { value: 'high' },
                    { value: 'xhigh' },
                    { value: 'max' },
                    ULTRACODE_EFFORT_OPTION,
                ],
            },
        },
        {
            value: 'opus[1m]',
            label: 'Opus (1M context)',
            description: 'Latest Opus model with a 1M context window.',
            effort: {
                default: 'high',
                values: [
                    { value: 'low' },
                    { value: 'medium' },
                    { value: 'high' },
                    { value: 'xhigh' },
                    { value: 'max' },
                    ULTRACODE_EFFORT_OPTION,
                ],
            },
        },
        {
            value: 'haiku',
            label: 'Haiku',
            description: 'Fast and efficient Claude model for simple tasks.',
        },
        {
            value: 'opusplan',
            label: 'Opus Plan',
            description: 'Use Opus while planning, then switch to Sonnet for execution.',
            effort: {
                default: 'high',
                values: [
                    { value: 'low' },
                    { value: 'medium' },
                    { value: 'high' },
                    { value: 'xhigh' },
                    { value: 'max' },
                    ULTRACODE_EFFORT_OPTION,
                ],
            },
        },
    ],
    DEFAULT: 'default',
};
export const findClaudeModelOption = (model) => {
    const normalizedModel = typeof model === 'string' ? model.trim() : '';
    if (!normalizedModel) {
        return null;
    }
    return CLAUDE_PREDEFINED_MODELS.OPTIONS.find((option) => option.value === normalizedModel) ?? null;
};
/** Exported for tests. */
export const extractClaudeEventModel = (event, sessionId) => {
    const eventSessionId = event.sessionId ?? event.session_id;
    if (eventSessionId && eventSessionId !== sessionId) {
        return null;
    }
    const contentModel = extractClaudeModelFromMessageContent(event.message?.content);
    if (contentModel) {
        return contentModel;
    }
    const directModel = event.model?.trim();
    if (directModel && !isPlaceholderProviderModel(directModel)) {
        return directModel;
    }
    const messageModel = event.message?.model?.trim();
    return messageModel && !isPlaceholderProviderModel(messageModel) ? messageModel : null;
};
const extractTaggedContent = (content, tagName) => {
    const escapedTagName = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`<${escapedTagName}>([\\s\\S]*?)<\\/${escapedTagName}>`).exec(content);
    return match ? match[1] : null;
};
const extractClaudeModelFromTextContent = (content) => {
    const localCommandStdout = extractTaggedContent(content, 'local-command-stdout');
    if (localCommandStdout !== null) {
        const cleanedStdout = stripAnsiSequences(localCommandStdout).replace(/\s+/g, ' ').trim();
        const changedModel = /(?:set|changed|switched)\s+model\s+to\s+(.+?)\.?$/i.exec(cleanedStdout);
        const stdoutModel = changedModel?.[1]?.trim();
        // A placeholder stdout hit must not shadow a real <model> tag further down.
        if (stdoutModel && !isPlaceholderProviderModel(stdoutModel)) {
            return stdoutModel;
        }
    }
    const modelTag = extractTaggedContent(content, 'model')?.trim();
    return modelTag && !isPlaceholderProviderModel(modelTag) ? modelTag : null;
};
const extractClaudeModelFromMessageContent = (content) => {
    if (typeof content === 'string') {
        return extractClaudeModelFromTextContent(content);
    }
    if (!Array.isArray(content)) {
        return null;
    }
    for (const part of content) {
        if (!part || typeof part !== 'object' || !('text' in part) || typeof part.text !== 'string') {
            continue;
        }
        // extractClaudeModelFromTextContent rejects placeholders, so a placeholder
        // part yields null here and a later part can still supply the real model.
        const model = extractClaudeModelFromTextContent(part.text);
        if (model) {
            return model;
        }
    }
    return null;
};
const readClaudeSessionModelFromJsonl = async (sessionId, jsonlPath) => {
    const content = await readFile(jsonlPath, 'utf8');
    const lines = content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    for (let index = lines.length - 1; index >= 0; index -= 1) {
        try {
            const event = JSON.parse(lines[index]);
            const model = extractClaudeEventModel(event, sessionId);
            if (model) {
                return { model };
            }
        }
        catch {
            // Skip malformed JSONL lines that can happen during concurrent writes.
        }
    }
    return null;
};
function toClaudeModelOption(model) {
    const predefined = findClaudeModelOption(model.value);
    const levels = model.supportedEffortLevels;
    const displayName = model.displayName || model.value;
    // Claude can give several built-in aliases the same upstream model as a label.
    const label = predefined && model.value !== model.resolvedModel && displayName === model.resolvedModel
        ? predefined.label + ' · ' + displayName
        : displayName;
    let effort = predefined?.effort;
    if (model.supportsEffort === false) {
        effort = undefined;
    }
    else if (levels?.length) {
        const values = levels.map(value => ({ value }));
        const hasUltracode = predefined?.effort?.values.some(option => option.value === CLAUDE_ULTRACODE_EFFORT);
        effort = {
            ...(levels.includes('high') ? { default: 'high' } : {}),
            values: hasUltracode && levels.includes('xhigh') ? [...values, ULTRACODE_EFFORT_OPTION] : values,
        };
    }
    return {
        value: model.value,
        label,
        description: model.description,
        ...(effort ? { effort } : {}),
    };
}
async function discoverClaudeModels() {
    const abortController = new AbortController();
    const { signal } = abortController;
    const timer = setTimeout(() => abortController.abort(), 5000);
    let probe;
    try {
        // Keep the SDK control channel open for initialization without sending a
        // user message. This creates neither an inference request nor a transcript.
        const prompt = (async function* () {
            if (!signal.aborted) {
                await new Promise(resolve => signal.addEventListener('abort', () => resolve(), { once: true }));
            }
        })();
        probe = query({ prompt, options: {
                abortController,
                cwd: tmpdir(),
                pathToClaudeCodeExecutable: resolveClaudeCodeExecutablePath(),
                settingSources: ['user'],
                persistSession: false,
                strictMcpConfig: true,
                tools: [],
            } });
        const models = await probe.supportedModels();
        const options = new Map();
        for (const model of models) {
            if (model.value?.trim() && !options.has(model.value)) {
                options.set(model.value, toClaudeModelOption(model));
            }
        }
        const first = options.keys().next().value;
        return first ? { OPTIONS: [...options.values()], DEFAULT: options.has('default') ? 'default' : first } : null;
    }
    catch {
        return null;
    }
    finally {
        clearTimeout(timer);
        abortController.abort();
        probe?.close();
    }
}
/** Supplies the Providers service with Claude Code's model picker entries. */
export class ClaudeProviderModels {
    cachedModels;
    discovery;
    async getSupportedModels() {
        if (this.cachedModels && this.cachedModels.expiresAt > Date.now()) {
            return this.cachedModels.definition;
        }
        // The composer, command menu and model settings can request this at once.
        // Share the CLI startup and keep failures on a shorter retry interval.
        this.discovery ??= discoverClaudeModels().then(models => {
            const definition = models ?? this.cachedModels?.definition ?? CLAUDE_PREDEFINED_MODELS;
            this.cachedModels = { definition, expiresAt: Date.now() + (models ? 30_000 : 5_000) };
            return definition;
        }).finally(() => { this.discovery = undefined; });
        return this.discovery;
    }
    async getCurrentActiveModel(sessionId) {
        if (!sessionId?.trim()) {
            return buildDefaultProviderCurrentActiveModel(await this.getSupportedModels());
        }
        try {
            const jsonlPath = sessionsDb.getSessionById(sessionId)?.jsonl_path;
            const activeModel = jsonlPath
                ? await readClaudeSessionModelFromJsonl(sessionId, jsonlPath)
                : null;
            if (activeModel?.model) {
                return activeModel;
            }
        }
        catch {
            // Fall through to the provider default when the session-backed lookup fails.
        }
        return buildDefaultProviderCurrentActiveModel(await this.getSupportedModels());
    }
}
