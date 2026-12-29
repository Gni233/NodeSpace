import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
const quickStart = readme.split('## 快速开始')[1].split('### 从源码运行')[0];
const releaseURL = 'https://github.com/Gni233/NodeSpace/releases';

test('quick start links to published installers and distinguishes source-only platforms', () => {
  assert.ok(quickStart.includes(`[GitHub Releases](${releaseURL})`));
  const documentedVersion = quickStart.match(/`(v\d+\.\d+\.\d+)` 的发行状态/);
  assert.ok(documentedVersion);
  const assetBase = `${releaseURL}/download/${documentedVersion[1]}`;
  assert.ok(quickStart.includes(`| Windows x64 | [NodeSpace.exe](${assetBase}/NodeSpace.exe)（NSIS 安装包） |`));
  assert.ok(quickStart.includes(`| Android | [NodeSpace.apk](${assetBase}/NodeSpace.apk)（Debug APK，需手动安装） |`));
  assert.match(quickStart, /\| macOS \|[^\n]*源码构建目标，尚未发布安装包/);
  assert.match(quickStart, /\| Linux \|[^\n]*源码构建目标，尚未发布安装包/);
});