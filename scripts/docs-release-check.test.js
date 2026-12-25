'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('node:child_process');
const { copyDir, copyFile } = require('./lib/docs-source-utils');
const { promoteValidatedDocs } = require('./docs-release-check');

function writeFile(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, value, 'utf8');
}

describe('docs release artifact promotion', () => {
  let tempRoot;
  let sourceRoot;
  let destinationRoot;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-release-promotion-test-'));
    sourceRoot = path.join(tempRoot, 'source');
    destinationRoot = path.join(tempRoot, 'destination');
    fs.mkdirSync(sourceRoot, { recursive: true });
    fs.mkdirSync(destinationRoot, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('replaces local docs with the exact validated artifact and build state', () => {
    writeFile(path.join(sourceRoot, 'docs', 'index.html'), 'validated');
    writeFile(path.join(sourceRoot, 'docs', 'nested', 'page.html'), 'nested');
    writeFile(
      path.join(sourceRoot, '.docs-build-state.json'),
      `${JSON.stringify({ status: 'ready', version: 'release-123' })}\n`
    );
    writeFile(path.join(destinationRoot, 'docs', 'stale.html'), 'stale');
    writeFile(
      path.join(destinationRoot, '.docs-build-state.json'),
      `${JSON.stringify({ status: 'ready', version: 'old' })}\n`
    );

    promoteValidatedDocs(sourceRoot, destinationRoot);

    expect(fs.readFileSync(path.join(destinationRoot, 'docs', 'index.html'), 'utf8')).toBe(
      'validated'
    );
    expect(fs.readFileSync(path.join(destinationRoot, 'docs', 'nested', 'page.html'), 'utf8')).toBe(
      'nested'
    );
    expect(fs.existsSync(path.join(destinationRoot, 'docs', 'stale.html'))).toBe(false);
    writeFile(path.join(destinationRoot, 'docs', 'index.html'), 'local edit');
    expect(fs.readFileSync(path.join(sourceRoot, 'docs', 'index.html'), 'utf8')).toBe('validated');
    expect(
      JSON.parse(fs.readFileSync(path.join(destinationRoot, '.docs-build-state.json'), 'utf8'))
    ).toEqual({ status: 'ready', version: 'release-123' });
  });

  it('keeps identical basenames separate and repairs a newer same-size edited image', () => {
    for (const name of ['one', 'two']) {
      writeFile(path.join(sourceRoot, 'img', name, 'with space.webp'), name);
    }
    const source = path.join(sourceRoot, 'img/one/with space.webp');
    const output = path.join(destinationRoot, 'img/one/with space.webp');
    copyDir(sourceRoot, destinationRoot);
    expect(fs.readFileSync(path.join(destinationRoot, 'img/two/with space.webp'), 'utf8')).toBe('two');
    expect(fs.statSync(output).ino).not.toBe(fs.statSync(source).ino);
    fs.writeFileSync(output, 'new');
    expect(fs.readFileSync(source, 'utf8')).toBe('one');
    copyDir(sourceRoot, destinationRoot);
    expect(fs.readFileSync(output, 'utf8')).toBe('one');
    expect(fs.readdirSync(destinationRoot)).toEqual(['img']);
  });

  it('falls back to an independent file when macOS cannot clone a batch', () => {
    const source = path.join(sourceRoot, 'input.webp');
    const output = path.join(destinationRoot, 'output.webp');
    writeFile(source, 'image');
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    const copy = jest.spyOn(childProcess, 'spawnSync').mockReturnValue({ status: 1 });
    try {
      copyFile(source, output);
      expect(copy).toHaveBeenCalledWith('/bin/cp', ['-c', source, expect.any(String)], expect.any(Object));
      expect(fs.readFileSync(output, 'utf8')).toBe('image');
      fs.writeFileSync(output, 'edit');
      expect(fs.readFileSync(source, 'utf8')).toBe('image');
      expect(fs.readdirSync(destinationRoot)).toEqual(['output.webp']);
    } finally {
      copy.mockRestore();
      Object.defineProperty(process, 'platform', platform);
    }
  });

  it('keeps the existing local artifact when the source build is not ready', () => {
    writeFile(path.join(sourceRoot, 'docs', 'index.html'), 'partial');
    writeFile(
      path.join(sourceRoot, '.docs-build-state.json'),
      `${JSON.stringify({ status: 'building' })}\n`
    );
    writeFile(path.join(destinationRoot, 'docs', 'index.html'), 'existing');

    expect(() => promoteValidatedDocs(sourceRoot, destinationRoot)).toThrow(
      'Validated docs artifact is not ready: building'
    );
    expect(fs.readFileSync(path.join(destinationRoot, 'docs', 'index.html'), 'utf8')).toBe(
      'existing'
    );
  });
});
