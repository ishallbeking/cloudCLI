import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { ClaudeProviderModels } from '../package/dist-server/server/modules/providers/list/claude/claude-models.provider.js';

test('discovers the configured Claude CLI catalog without sending a conversation', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'cloudcli-claude-models-'));
  const executable = path.join(directory, 'claude');
  const script = path.join(directory, 'cli.cjs');
  const trace = path.join(directory, 'trace');
  const previous = process.env.CLAUDE_CLI_PATH;
  const modelId = 'gateway/example[1m]';
  const models = [
    {value: 'default', displayName: 'Default'},
    ...['opus', 'sonnet', 'haiku'].map(value => ({value, displayName: modelId, resolvedModel: modelId})),
    {value: modelId, displayName: 'Example · Gateway', description: 'via gateway', supportsEffort: true, supportedEffortLevels: ['low', 'high', 'xhigh']},
    {value: modelId, displayName: 'Duplicate'},
  ];
  await writeFile(script, [
    "const fs = require('node:fs');",
    "const readline = require('node:readline');",
    'const models = ' + JSON.stringify(models) + ';',
    'const trace = ' + JSON.stringify(trace) + ';',
    "fs.appendFileSync(trace, process.argv.includes('--no-session-persistence') ? 'no-session\\n' : 'persistent\\n');",
    "readline.createInterface({input: process.stdin}).on('line', line => {",
    "  const frame = JSON.parse(line);",
    "  if (frame.type === 'user') fs.appendFileSync(trace, 'user\\n');",
    "  if (frame.request?.subtype === 'initialize') {",
    "    console.log(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:frame.request_id,response:{models,commands:[],agents:[],account:{}}}}));",
    '  }',
    '});',
  ].join('\n'));
  const quote = value => "'" + value.replaceAll("'", "'\"'\"'") + "'";
  const launcher = ['#!/bin/sh', 'exec ' + quote(process.execPath) + ' ' + quote(script) + ' "$@"', ''];
  await writeFile(executable, launcher.join(String.fromCharCode(10)), {mode: 0o700});
  try {
    process.env.CLAUDE_CLI_PATH = executable;
    const adapter = new ClaudeProviderModels();
    const [catalog, concurrent] = await Promise.all([adapter.getSupportedModels(), adapter.getSupportedModels()]);
    assert.equal(catalog, concurrent);
    assert.equal(await adapter.getSupportedModels(), catalog);
    assert.equal(catalog.DEFAULT, 'default');
    assert.deepEqual(catalog.OPTIONS.map(row => row.value), ['default', 'opus', 'sonnet', 'haiku', modelId]);
    assert.deepEqual(catalog.OPTIONS.map(row => row.label), [
      'Default', 'Opus · ' + modelId, 'Sonnet · ' + modelId, 'Haiku · ' + modelId, 'Example · Gateway',
    ]);
    assert.deepEqual(catalog.OPTIONS.at(-1).effort?.values.map(option => option.value), ['low', 'high', 'xhigh']);
    assert.equal(await readFile(trace, 'utf8'), 'no-session\n');
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_CLI_PATH;
    else process.env.CLAUDE_CLI_PATH = previous;
    await rm(directory, { recursive: true, force: true });
  }
});
