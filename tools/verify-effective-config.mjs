#!/usr/bin/env node

import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseConfigMap } from '../site/wrt/lib/profile-baseline.js';

const SYMBOL_RE = /^[A-Za-z0-9_+@./-]+$/;
const RESULT_CODE = 'configuration-override-mismatch';

function fail(message) {
  throw new Error(message);
}

export function parseOverrideDocument(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('配置覆盖文档必须是对象');
  const unknown = Object.keys(input).filter((key) => !['schema', 'overrides'].includes(key));
  if (unknown.length) fail(`配置覆盖文档包含未知字段：${unknown[0]}`);
  if (input.schema !== 1) fail('配置覆盖文档的 schema 必须为 1');
  if (!Array.isArray(input.overrides)) fail('overrides 必须是数组');
  if (input.overrides.length > 50000) fail('配置覆盖数量超过 50000');

  const seen = new Set();
  return input.overrides.map((entry, index) => {
    if (!Array.isArray(entry) || entry.length !== 2) fail(`第 ${index} 个配置覆盖必须是 [symbol, value] 键值对`);
    const [symbol, raw] = entry;
    if (typeof symbol !== 'string' || !SYMBOL_RE.test(symbol)) fail(`第 ${index} 个配置覆盖的 symbol 无效`);
    if (seen.has(symbol)) fail(`重复的配置覆盖 symbol：${symbol}`);
    seen.add(symbol);
    if (raw !== null && (typeof raw !== 'string' || !raw || /[\r\n\0]/.test(raw))) fail(`配置覆盖 ${symbol} 的值无效`);
    return [symbol, raw];
  });
}

export function verifyEffectiveConfig({ overrides, configText, stage = 'post-defconfig' }) {
  const requested = parseOverrideDocument(overrides);
  const actualValues = parseConfigMap(configText);
  const mismatches = [];
  for (const [symbol, requestedValue] of requested) {
    const actualValue = actualValues.get(symbol) ?? (requestedValue === null ? null : 'n');
    if (actualValue !== requestedValue) {
      mismatches.push({
        symbol,
        requested: requestedValue,
        actual: actualValue,
        reason: 'effective-value-differs',
      });
    }
  }
  return {
    schema: 1,
    result: mismatches.length ? 'failure' : 'pass',
    code: mismatches.length ? RESULT_CODE : null,
    stage,
    checked: requested.length,
    mismatchCount: mismatches.length,
    mismatches,
  };
}

function parseArgs(argv) {
  const options = { stage: 'post-defconfig' };
  for (let index = 0; index < argv.length; index++) {
    const name = argv[index];
    if (!['--overrides', '--config', '--out', '--stage'].includes(name)) fail(`未知参数：${name}`);
    const value = argv[++index];
    if (!value || value.startsWith('--')) fail(`缺少参数 ${name} 的值`);
    options[name.slice(2)] = value;
  }
  for (const required of ['overrides', 'config', 'out']) {
    if (!options[required]) fail(`缺少必填参数 --${required}`);
  }
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(options.stage)) fail('无效的 stage 参数');
  return options;
}

function writeReport(path, report) {
  const absolute = resolve(path);
  const temporary = `${absolute}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  renameSync(temporary, absolute);
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const overrides = JSON.parse(readFileSync(resolve(options.overrides), 'utf8'));
  const configText = readFileSync(resolve(options.config), 'utf8');
  const report = verifyEffectiveConfig({ overrides, configText, stage: options.stage });
  writeReport(options.out, report);
  if (report.result === 'failure') {
    console.error(`::error::${RESULT_CODE}: 编译前有 ${report.mismatchCount} 个显式配置覆盖被改变`);
    process.exitCode = 1;
    return;
  }
  console.log(`Verified ${report.checked} explicit configuration override(s).`);
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`::error::配置核验输入无效：${error.message}`);
    process.exitCode = 2;
  }
}
