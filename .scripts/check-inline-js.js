/*
 * Knight's Blog 内联 JS 语法自检
 * 用法: node .scripts/check-inline-js.js [include 文件...]
 * 默认检查 _includes/my-head.html 与 _includes/my-scripts.html
 * 检查: 每个 <script> 块可被语法编译、无 // 行注释风险、IIFE 结尾形态
 * 背景: compress 布局剥换行，// 注释会截断整段脚本（已弄挂站点两次）
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.resolve(__dirname, '..');
const defaults = ['_includes/my-head.html', '_includes/my-scripts.html'];
const files = process.argv.slice(2).length ? process.argv.slice(2) : defaults;

let fail = 0;

for (const rel of files) {
  const full = path.isAbsolute(rel) ? rel : path.join(repoRoot, rel);
  if (!fs.existsSync(full)) {
    console.log('MISSING FILE: ' + rel);
    fail++;
    continue;
  }
  const html = fs.readFileSync(full, 'utf8');
  const blocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  console.log('== ' + rel + ' : ' + blocks.length + ' script block(s)');

  blocks.forEach((m, i) => {
    const code = m[1];
    const label = rel + ' block ' + (i + 1);

    /* 1. 语法编译检查（不执行） */
    try {
      new vm.Script(code, { filename: label });
      console.log('  [' + label + '] syntax OK');
    } catch (e) {
      console.log('  [' + label + '] SYNTAX ERROR: ' + e.message);
      fail++;
    }

    /* 2. 行注释风险：先剥掉块注释，再排除协议头冒号斜杠 */
    const stripped = code.replace(/\/\*[\s\S]*?\*\//g, '');
    const lineComments = stripped.split('\n').filter(l => /(^|[^:])\/\//.test(l));
    if (lineComments.length) {
      console.log('  [' + label + '] // line-comment risk (compress strips newlines!):');
      lineComments.forEach(l => console.log('    ' + l.trim().slice(0, 90)));
      fail++;
    }

    /* 3. IIFE 结尾形态统计（信息项，不判失败） */
    const closers = (code.match(/\}\s*\(\s*window\s*,\s*document\s*\)\s*;?/g) || []).length;
    if (closers) console.log('  [' + label + '] IIFE closers }(window, document);: ' + closers);
  });
}

console.log('---');
if (fail) {
  console.log('CHECK FAILED: ' + fail + ' issue(s)');
  process.exit(1);
}
console.log('CHECK PASSED');
