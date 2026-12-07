#!/usr/bin/env node
// Reads only the immutable AutoBuild routing envelope from one build-request.json.
// It intentionally does not parse Catalog/Kconfig/build semantics; those belong to the branch worker.

import { appendFileSync, readFileSync } from 'node:fs';
import {
  buildActionRunTitle,
  buildEnvironmentIdentity,
  normalizeBuildCommit,
  normalizeBuildEnvironment,
  parseBuildIssueTitleIdentity,
} from '../site/wrt/lib/build-identity.js';

const REQUEST_ID_RE = /^\d{6}_\d{4}$/;
const ROUTABLE_SCHEMAS = new Set([5, 6]);

function fail(message) {
  console.error(`构建请求身份校验失败：${message}`);
  process.exit(1);
}

const manifestPath = String(process.env.REQUEST_MANIFEST || '').trim();
if (!manifestPath) fail('必须设置 REQUEST_MANIFEST');

let manifest;
try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); }
catch (error) { fail(`无法读取请求清单：${error.message}`); }
if (!manifest || manifest.version !== 1 || !Array.isArray(manifest.files)) fail('请求清单格式无效');
if (manifest.files.length !== 1 || manifest.files[0]?.type !== 'json') {
  fail('分支路由必须且只能有一个 build-request.json');
}

let request;
try { request = JSON.parse(readFileSync(manifest.files[0].path, 'utf8')); }
catch (error) { fail(`无法读取 build-request.json：${error.message}`); }
if (!request || !ROUTABLE_SCHEMAS.has(request.schema)) {
  fail(`不支持的 build-request schema：${JSON.stringify(request?.schema)}（路由仅接受 schema 5 或 6）`);
}

const sourceEnv = normalizeBuildEnvironment(request.sourceEnv);
if (!sourceEnv || sourceEnv !== String(request.sourceEnv || '').trim().replace(/^refs\/heads\//, '').replace(/^origin\//, '')) {
  fail(`sourceEnv 无效：${JSON.stringify(request.sourceEnv)}`);
}
const requestCommit = normalizeBuildCommit(request.requestCommit);
if (!requestCommit) fail('requestCommit 必须是 40 位完整 Git 提交哈希');
const requestId = String(request.requestId || '').trim();
if (!REQUEST_ID_RE.test(requestId)) fail(`requestId 无效：${JSON.stringify(request.requestId)}`);

const issueTitle = String(process.env.ISSUE_TITLE || '').trim();
const titleIdentity = parseBuildIssueTitleIdentity(issueTitle);
const requester = String(process.env.REQUESTER || '').trim();
const issueNumber = Number(process.env.ISSUE_NUMBER || '0');
if (issueTitle.startsWith('[build]')) {
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) fail('Issue 编号必须为正整数');
  if (!titleIdentity.requestId) fail('Issue 标题不包含有效的构建请求身份');
  const sourceIdentity = buildEnvironmentIdentity(sourceEnv);
  if (titleIdentity.sourceEnv !== sourceIdentity) {
    fail(`Issue 标题分支身份不一致：request=${sourceIdentity || 'main'}, title=${titleIdentity.sourceEnv || 'main'}`);
  }
  if (titleIdentity.requestId !== requestId) {
    fail(`Issue 标题请求编号不一致：request=${requestId}, title=${titleIdentity.requestId}`);
  }
}

const runTitle = issueTitle.startsWith('[build]')
  ? buildActionRunTitle(requester, issueNumber, issueTitle, sourceEnv)
  : '';
if (issueTitle.startsWith('[build]') && !runTitle) {
  console.warn('Actions 展示标题不可用，缺少展示信息，路由继续执行');
}

const lines = [
  `request_branch=${sourceEnv}`,
  `request_commit=${requestCommit}`,
  `request_id=${requestId}`,
  `run_title=${runTitle}`,
];
const output = String(process.env.GITHUB_OUTPUT || '').trim();
if (output) appendFileSync(output, `${lines.join('\n')}\n`);
console.log(lines.join('\n'));
