#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const config = resolve(args.config || 'openwrt/.config');
const bin = resolve(args.bin || 'openwrt/bin');
const out = resolve(args.out || 'optional-packages');
if (!existsSync(config)) throw new Error(`找不到配置文件：${config}`);

const modules = [...readFileSync(config, 'utf8').matchAll(/^CONFIG_PACKAGE_([A-Za-z0-9._+-]+)=m$/gm)]
  .map((match) => match[1]).sort();
const files = [];
const walk = (dir) => {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(?:ipk|apk)$/i.test(name)) files.push(path);
  }
};
walk(bin);
mkdirSync(out, { recursive: true });
const copied = [];
for (const name of modules) {
  const hits = files.filter((path) => {
    const file = basename(path);
    return file.startsWith(`${name}_`) || file.startsWith(`${name}-`);
  });
  for (const path of hits) {
    const file = basename(path);
    if (!copied.some((item) => item.file === file)) {
      copyFileSync(path, join(out, file));
      copied.push({ package: name, file });
    }
  }
}
const missing = modules.filter((name) => !copied.some((item) => item.package === name));
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ schema: 1, modules, copied, missing }, null, 2) + '\n');
writeFileSync(join(out, 'README.txt'),
  '可选软件包\n\n' +
  '这些软件包在菜单配置中选择为 M：已编译，但未写入固件。\n' +
  '安装前请确认软件包与本次固件的架构、内核和依赖完全一致。\n');
console.log(`可选软件包：${modules.length} 个 CONFIG_PACKAGE_*=m 符号共导出 ${copied.length} 个文件；缺失 ${missing.length} 个`);
