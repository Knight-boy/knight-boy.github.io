/*
 * Knight's Blog 文章发布前自检脚本
 * 用法: node .scripts/check-post.js "<文章路径>"
 * 检查: Liquid 字面量 / BOM / front matter 外直引号 / mermaid 高危字符 / 章节结构
 */
const fs = require('fs');

const file = process.argv[2];
if (!file) {
  console.error('usage: node check-post.js <post.md>');
  process.exit(1);
}

const t = fs.readFileSync(file, 'utf8');
let fail = 0;

/* Liquid 字面量会炸 Jekyll 构建 */
const liquid = (t.match(/\{\{/g) || []).length + (t.match(/\{%/g) || []).length;
console.log('literal {{/{%:', liquid);
if (liquid) fail++;

/* BOM 会导致渲染异常 */
const bom = t.charCodeAt(0) === 0xFEFF;
console.log('BOM:', bom);
if (bom) fail++;

/* 剥掉 front matter 后再查直引号（YAML 里的直引号安全） */
let body = t;
const fm = t.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/);
if (fm) body = t.slice(fm[0].length);

const lines = body.split('\n');
let inFence = false;
let quoteCount = 0;
lines.forEach((l, i) => {
  if (l.trim().startsWith('```')) { inFence = !inFence; return; }
  /* 行内代码里的直引号不会被 smartypants 处理，先剥掉再判定 */
  const prose = l.replace(/`[^`]*`/g, '');
  if (!inFence && prose.includes('"')) {
    quoteCount++;
    console.log('straight-quote L' + (i + 1) + ': ' + l.trim().slice(0, 80));
  }
});
console.log('straight quotes in prose:', quoteCount);
if (quoteCount) fail++;

/* mermaid 源码检查 */
const mm = [...body.matchAll(/``` mermaid\r?\n([\s\S]*?)```/g)];
console.log('mermaid blocks:', mm.length);
mm.forEach((m, i) => console.log('--- mermaid ' + (i + 1) + ' ---\n' + m[1]));
const risky = mm.filter(m => /[()`'"]/.test(m[1]));
if (risky.length) {
  console.log('RISKY mermaid labels (parens/quotes/backticks):');
  risky.forEach(m => console.log(m[1]));
  fail++;
}

/* 章节结构与互链（跟踪围栏状态，代码块内的示例不算数） */
console.log('--- sections ---');
const links = [];
let inFence2 = false;
body.split('\n').forEach((l, i) => {
  if (l.trim().startsWith('```')) { inFence2 = !inFence2; return; }
  if (inFence2) return;
  if (l.startsWith('## ')) console.log('L' + (i + 1) + ': ' + l);
  const m = l.match(/\[[^\]]+\]\((\/[a-z]+\/[^)]+)\)/);
  if (m) links.push(m[1]);
});
if (links.length) {
  console.log('--- cross-links ---');
  links.forEach(x => console.log(' ' + x));
}

console.log('---');
if (fail) {
  console.log('CHECK FAILED: ' + fail + ' issue(s)');
  process.exit(1);
}
console.log('CHECK PASSED');
