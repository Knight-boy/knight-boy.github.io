#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CHECK_POST = path.join(ROOT, '.scripts', 'check-post.js');
const CHECK_INLINE = path.join(ROOT, '.scripts', 'check-inline-js.js');
const INLINE_FILES = new Set(['_includes/my-head.html', '_includes/my-scripts.html']);
const POST_RE = /(^|\/)_posts\/.*\.md$/;

function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${(r.stderr || '').trim()}`);
  }
  return r.stdout;
}

function classify(paths) {
  const posts = [];
  const inline = [];
  for (const rel of paths) {
    const p = rel.replace(/\\/g, '/');
    if (INLINE_FILES.has(p)) inline.push(p);
    else if (POST_RE.test(p)) posts.push(p);
  }
  posts.sort();
  inline.sort();
  return { posts, inline };
}

function runJob(job) {
  if (!fs.existsSync(job.script)) {
    return `content-check: checker missing: ${job.script}`;
  }
  const r = spawnSync(process.execPath, [job.script, ...job.args], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const output = `${r.stdout || ''}${r.stderr || ''}`.trimEnd();
  if (output) console.log(output);
  if (r.error || r.status !== 0) {
    if (r.error) console.error(`content-check: ${r.error.message}`);
    return `content-check: CHECK FAILED for ${job.label}`;
  }
  return null;
}

function checkRange(base, head) {
  const changed = git(['diff', '--name-only', '-z', '--diff-filter=ACMR', '--no-renames', base, head])
    .split('\0')
    .filter(Boolean);
  const { posts, inline } = classify(changed);
  if (!posts.length && !inline.length) {
    console.log('content-check: nothing to check');
    return 0;
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-content-check-'));
  try {
    const jobs = [];
    posts.forEach((rel, i) => {
      const file = path.join(tmp, `post-${i}.md`);
      fs.writeFileSync(file, git(['show', `${head}:${rel}`]), 'utf8');
      jobs.push({ label: rel, script: CHECK_POST, args: [file] });
    });
    if (inline.length) {
      const files = inline.map((rel, i) => {
        const file = path.join(tmp, `inline-${i}-${path.basename(rel)}`);
        fs.writeFileSync(file, git(['show', `${head}:${rel}`]), 'utf8');
        return file;
      });
      jobs.push({ label: inline.join(', '), script: CHECK_INLINE, args: files });
    }

    const failures = [];
    for (const job of jobs) {
      const failure = runJob(job);
      if (failure) failures.push(failure);
    }
    if (failures.length) {
      for (const f of failures) console.error(f);
      return 1;
    }
    console.log(`content-check: CHECK PASSED (${posts.length} post(s), ${inline.length} inline JS)`);
    return 0;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function main(argv) {
  const [base, head] = argv.slice(2);
  if (!base || !head) {
    console.error('usage: node .scripts/check-changed.js <base> <head>');
    return 1;
  }
  try {
    return checkRange(base, head);
  } catch (e) {
    console.error(`content-check: ${e.message}`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv);
}

module.exports = { classify, checkRange };
