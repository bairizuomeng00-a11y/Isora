import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { asInstalled, checkManifest, extensionID, readManifest } from './manifest';
import { safeRelative, stagePackage } from './package';

const sample = path.resolve('tests/sample');
const expected = 'dkfedhlgnlgdghcfhldgjknemeggnncn';
let temp: string;
const staging = () => fs.mkdtempSync(path.join(temp, 'stage-'));
beforeEach(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'Isora-Extension-Test-'));
});
afterEach(() => fs.rmSync(temp, { force: true, recursive: true }));
const zip = (...files: string[]) => {
  const dest = path.join(temp, 'ext.zip');
  execFileSync('/usr/bin/zip', ['-q', '-0', '-r', '-y', dest, ...files], { cwd: temp });
  return dest;
};
function demo() {
  const dir = path.join(temp, 'Test');
  fs.cpSync(sample, dir, { recursive: true });
  return dir;
}

describe('共享扩展库', () => {
  it('导入的扩展保留公钥 ID、弹窗、选项页与权限', () => {
    const { entry, permissions, icon } = readManifest(sample, sample, true);
    expect(entry).toMatchObject({
      id: expected,
      version: '1.0.0',
      popup: 'popup.html',
      options: 'options.html',
      defaultEnabled: false,
    });
    expect(icon).toMatch(/^data:image\/png;base64,/);
    expect(permissions).toEqual([]);
    const selected = asInstalled(entry);
    expect(selected.enabled).toBe(true);
    expect(selected).not.toHaveProperty('defaultEnabled');
    expect(checkManifest(selected).entry.id).toBe(expected);
    expect(readManifest(sample, path.join(temp, 'new')).entry.id).toBe(expected);
  });
  it('权限变更后需重新核对，未批准的清单不得从库中加载', () => {
    const root = demo(),
      m = path.join(root, 'manifest.json'),
      entry = readManifest(root).entry;
    const data = JSON.parse(fs.readFileSync(m, 'utf8'));
    data.permissions.push('tabs');
    fs.writeFileSync(m, JSON.stringify(data));
    expect(() => checkManifest(entry)).toThrow(/清单/);
    expect(() => checkManifest(asInstalled(entry))).toThrow(/清单/);
  });
  it('无公钥扩展根据稳定的安装目录区分', () => {
    expect(extensionID(undefined, temp)).toMatch(/^[a-p]{32}$/);
    expect(extensionID(undefined, temp + '2')).not.toEqual(extensionID(undefined, temp));
    expect(() => extensionID('!invalid', temp)).toThrow();
  });
  it('文件夹、普通 ZIP 和外层目录打包的文件清单相同', async () => {
    const dir = demo();
    const folder = await stagePackage(dir, staging());
    const test = await stagePackage(zip('Test'), staging());
    expect(test.count).toEqual(5);
    expect(test.digest).toBe(folder.digest);
    expect(readManifest(test.directory).entry.id).toBe(expected);
    const flat = path.join(temp, 'flat.zip');
    execFileSync('/usr/bin/zip', ['-qr', flat, ...fs.readdirSync(dir)], { cwd: dir });
    expect((await stagePackage(flat, staging())).digest).toBe(folder.digest);
  });
  it('同名文件或多个扩展时拒绝导入', async () => {
    const root = demo();
    fs.cpSync(root, path.join(temp, 'Second'), { recursive: true });
    await expect(stagePackage(zip('Test', 'Second'), staging())).rejects.toThrow(/一个扩展/);
  });
  it('没有完整性保障的 ZIP 不可导入', async () => {
    const dir = demo();
    fs.writeFileSync(path.join(dir, 'extra.txt'), 'test text content line');
    const archive = zip('Test'),
      bytes = fs.readFileSync(archive);
    const offset = bytes.indexOf('test text content line');
    expect(offset).toBeGreaterThan(0);
    bytes[offset] = 120;
    fs.writeFileSync(archive, bytes);
    await expect(stagePackage(archive, staging())).rejects.toThrow(/校验/);
  });
  it('不追踪目录或压缩包内的符号链接', async () => {
    const root = demo();
    fs.symlinkSync('options.html', path.join(root, 'alias.html'));
    await expect(stagePackage(root, staging())).rejects.toThrow(/符号链接/);
    await expect(stagePackage(zip('Test'), staging())).rejects.toThrow(/符号链接/);
  });
  it('空目录不能导入，单文件大小受限', async () => {
    await expect(stagePackage(staging(), staging())).rejects.toThrow(/manifest/);
    const root = demo(),
      file = path.join(root, 'large.bin');
    fs.writeFileSync(file, '');
    fs.truncateSync(file, 33 * 1024 * 1024);
    await expect(stagePackage(root, staging())).rejects.toThrow(/32 MB/);
  });
  it.each([
    '../outside',
    '/absolute',
    'X:/file',
    'a//b',
    './bad',
    'a/../file',
    'a\\b',
    'foo.asar/doc',
    'dir/\0name',
  ])('拒绝非相对扩展路径 %s', (value) => expect(() => safeRelative(value)).toThrow());
});
