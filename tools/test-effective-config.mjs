#!/usr/bin/env node

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseOverrideDocument, verifyEffectiveConfig } from './verify-effective-config.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const workflow = readFileSync(join(root, '.github', 'workflows', 'custom-build.yml'), 'utf8');
const requestParser = readFileSync(join(root, 'tools', 'parse-request.mjs'), 'utf8');
assert.doesNotMatch(requestParser, /validateConfig\s*\(/,
  'Worker 重构不得把整份原生 baseline 当作交互式用户编辑来校验');
assert.equal(verifyEffectiveConfig({ overrides: { schema: 1, overrides: [] },
  configText: 'CONFIG_HIDDEN_NATIVE_DEFAULT=y\nCONFIG_NATIVE_STRING="value"\n' }).checked, 0,
  '没有显式覆盖时，保真门禁必须保留原生值而不检查它们');

const requested = {
  schema: 1,
  overrides: [
    ['PACKAGE_example', 'y'],
    ['PACKAGE_module', 'm'],
    ['FEATURE_DISABLED', 'n'],
    ['TARGET_ROOTFS_PARTSIZE', '512'],
    ['BUILD_SUFFIX', '"custom"'],
  ],
};

const pass = verifyEffectiveConfig({
  overrides: requested,
  configText: [
    'CONFIG_PACKAGE_example=y',
    'CONFIG_PACKAGE_module=m',
    '# CONFIG_FEATURE_DISABLED is not set',
    'CONFIG_TARGET_ROOTFS_PARTSIZE=512',
    'CONFIG_BUILD_SUFFIX="custom"',
    'CONFIG_UNTOUCHED_CHANGED=y',
    '',
  ].join('\n'),
});
assert.equal(pass.result, 'pass');
assert.equal(pass.checked, 5);
assert.equal(pass.mismatchCount, 0);

const mismatch = verifyEffectiveConfig({
  overrides: requested,
  configText: [
    '# CONFIG_PACKAGE_example is not set',
    'CONFIG_PACKAGE_module=y',
    'CONFIG_TARGET_ROOTFS_PARTSIZE=256',
    'CONFIG_BUILD_SUFFIX="other"',
    '',
  ].join('\n'),
});
assert.equal(mismatch.result, 'failure');
assert.equal(mismatch.code, 'configuration-override-mismatch');
assert.deepEqual(mismatch.mismatches.map(({ symbol }) => symbol), [
  'PACKAGE_example', 'PACKAGE_module', 'TARGET_ROOTFS_PARTSIZE', 'BUILD_SUFFIX',
]);
assert(!mismatch.mismatches.some(({ symbol }) => symbol === 'FEATURE_DISABLED'),
  '缺失的符号具有 Kconfig 的 n 语义');

assert.throws(() => parseOverrideDocument({ schema: 1, overrides: [], plugins: ['x'] }), /未知字段/);
assert.throws(() => parseOverrideDocument({ schema: 1, overrides: [['A', 'y'], ['A', 'n']] }), /重复的配置覆盖 symbol/);
assert.throws(() => parseOverrideDocument({ schema: 2, overrides: [] }), /schema 必须为 1/);

const verificationAt = workflow.indexOf('核验显式配置覆盖');
const mirrorAt = workflow.indexOf('应用软件包镜像（APK/OPKG）');
const downloadAt = workflow.indexOf('下载依赖包');
assert(verificationAt >= 0 && mirrorAt > verificationAt && downloadAt > verificationAt,
  '显式覆盖必须在软件包配置、下载和编译之前完成核验');
assert.match(workflow, /--overrides request-overrides\.json[\s\S]*--config openwrt\/\.config[\s\S]*--out config-verification\.json/);
assert.match(workflow, /request-overrides\.json\s+config-verification\.json/,
  'CONFIG 产物必须保留核验报告');
assert.match(workflow, /request-overrides\.json config-verification\.json request-audit\.json/,
  '失败日志必须保留核验报告');
assert.doesNotMatch(workflow.slice(verificationAt, mirrorAt), /plugins|diff -u/,
  '保真门禁不得检查 plugins 或比较整份配置');

const temp = mkdtempSync(join(tmpdir(), 'weig-effective-config-'));
try {
  const overridesPath = join(temp, 'request-overrides.json');
  const configPath = join(temp, '.config');
  const reportPath = join(temp, 'config-verification.json');
  writeFileSync(overridesPath, `${JSON.stringify(requested)}\n`, 'utf8');
  writeFileSync(configPath, '# CONFIG_PACKAGE_example is not set\n', 'utf8');
  const result = spawnSync(process.execPath, [
    join(root, 'tools', 'verify-effective-config.mjs'),
    '--overrides', overridesPath,
    '--config', configPath,
    '--out', reportPath,
    '--stage', 'post-defconfig',
  ], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 1);
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  assert.equal(report.code, 'configuration-override-mismatch');
  assert.equal(report.stage, 'post-defconfig');
} finally {
  rmSync(temp, { recursive: true, force: true });
}

const omitted = {schema:1,overrides:[['COUNT',null]]};
assert.equal(verifyEffectiveConfig({overrides:omitted,configText:''}).result, 'pass');
for(const line of ['CONFIG_COUNT=0', 'CONFIG_COUNT=160', '# CONFIG_COUNT is not set']) {
  assert.equal(verifyEffectiveConfig({overrides:omitted,configText:line+'\n'}).result, 'failure',
    '省略不等于数值零、默认值或布尔 N');
}
console.log('effective configuration verification tests passed');
