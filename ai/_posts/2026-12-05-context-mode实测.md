---
title: "实测 context-mode：省下的不是 token，是你的读文件习惯"
date: 2026-12-05
modified: 2026-12-25 01:49:30 +08:00
image: /assets/img/blog/ai-agent-architecture.webp
description: >
  context-mode 宣称能把 99.4% 的工具输出挡在上下文之外。我在自己的博客仓库里做了对照实验：同一任务、同一模型、装与不装各跑一遍，用 step_finish 的 token 数据说话。结论是它确实把 40KB 文件的读取挡在了外面，但整场会话的总 token 反而涨了 5.7%，它自己记录的 kept_out 是 0%。
author: author2
comments: true
---

上一篇 [AI 的记忆系统](/ai/2026-12-02-AI的记忆系统/) 讲的是上下文预算怎么分配，这一篇讲怎么省——拿一个 3.5 万 star 的插件当真。

`context-mode` 的卖点很直接：agent 读文件、跑命令、抓网页，结果全灌进上下文；它把这些活挪到本地沙箱，完整输出存进 SQLite，只把你要的那一段给模型。README 里的头号数字是 **99.4%**——36 个单次输出超过 10KB 的行，中位数被挡在上下文之外。

数字很漂亮，但它是自家 bench、按字节算的。我想知道的是另一件事：**在一场真实的博客维护任务里，整场会话的 token 会变多还是变少。**

## 一、它到底怎么拦

它不是记忆系统，是**上下文减载器**，核心就一个 `PreToolUse` 钩子：

``` mermaid
flowchart TD
    A[工具调用] --> B{PreToolUse 钩子}
    B -->|大输出 联网 构建命令| C[拒绝 并提示改用 ctx_execute]
    B -->|小调用| D[原样执行]
    C --> E[agent 改写脚本]
    E --> F[本地沙箱运行]
    F --> G[完整输出写入 SQLite]
    F --> H[只把脚本 print 的内容回给模型]
```

拦截面不止读文件：`WebFetch`、`curl`/`wget`、内联 HTTP 请求、构建命令，以及 `cat`/`tail` 这种整文件倾倒，都在检查范围内。阈值是一个叫 `OUTPUT_CAP` 的常量——**16,384 字节**；带行号范围的 `Read` 不受影响。

完整输出落在 `~/.context-mode/projects/<hash>/context.db`，用 FTS5 建索引，之后可以 `ctx_search` 检索、`ctx_resume` 在压缩后捞回 2KB 状态块。

一共 9 个 MCP 工具：`ctx_execute`、`ctx_batch`、`ctx_index`、`ctx_search`、`ctx_resume`、`ctx_stats`、`ctx_doctor`、`ctx_upgrade`、`ctx_purge`。

还有一个细节值得提前说：**它不是开源项目**，许可证是 ELv2（source-available）。自己用没问题，但别当成 MIT 往产品里塞。

## 二、实验设计

环境：Windows、OpenCode v2.4.2、Node v24.19.0、同一个默认模型。方法是最朴素的 A/B：

- 插件通过项目级配置启用（`.opencode/opencode.json` 的 `plugins` 数组），只影响这个仓库
- 每组任务用 `opencode run --auto --archived --format json` 各跑一遍，装与不装
- 从 JSONL 的 `step_finish` 事件里累加 token

``` mermaid
flowchart TD
    T[同一任务与同一模型] --> R1[不装插件]
    T --> R2[装 context-mode]
    R1 --> M[step_finish 累加 token]
    R2 --> M
    M --> C[比较新输入 缓存读 峰值上下文]
```

两组任务都取自真实待办：

| 组 | 任务 | 规模 |
| --- | --- | --- |
| A | 审计 `ai/_posts` 全部文章的 front matter 与字数 | 15 篇，共 187KB，单篇最大 33KB |
| B | 分析 `_sass/my-style.scss` 的章节行数与高频选择器 | 单文件 40.4KB，超过 16KB 阈值 |

指标口径要区分清楚，否则很容易被“省了 59%”这种话术带走：

- **新输入** = `tokens.input`，这一轮真正新算的
- **缓存读** = `tokens.cache.read`，每轮重读的历史上下文
- **峰值上下文** = 单轮 `input + cache.read` 的最大值，决定你会不会撞上限

## 三、数据

**任务 A：多小文件**

| 指标 | 不装 | 装 | 变化 |
| --- | --- | --- | --- |
| 新输入 | 20,458 | 26,461 | +29% |
| 缓存读 | 71,104 | 85,376 | +20% |
| 输入合计 | 91,562 | 111,837 | +22% |
| 输出 | 2,175 | 3,174 | +46% |
| 峰值上下文 | 21,689 | 27,368 | +26% |
| 工具调用 | read 3 次、grep 5 次 | `ctx_execute` 4 次 | — |

**任务 B：单文件 40KB**

| 指标 | 不装 | 装 | 变化 |
| --- | --- | --- | --- |
| 新输入 | 27,634 | 11,364 | **−59%** |
| 缓存读 | 121,372 | 146,172 | +20% |
| 输入合计 | 149,006 | 157,536 | +5.7% |
| 输出 | 3,931 | 3,565 | −9% |
| 峰值上下文 | 28,749 | 27,779 | −3.4% |
| 工具调用 | read 6 次、grep 5 次 | `ctx_execute` 7 次 | — |

两组答案的正确性一致：审计都是 39,155 个汉字、123 个 h2，都指出 `2026-10-31-vibe-coding.md` 缺 `modified`；CSS 分析都得出 1572 与 1573 行的章节划分（差一行是口径分歧，不是错）。

## 四、三个反直觉的发现

**一、新输入确实降了 59%，但总量反而涨。**

任务 B 里 40KB 文件压根没进上下文——agent 改成写脚本、只拿回摘要，新输入从 27.6K 掉到 11.4K。可为什么总量还涨了 5.7%？因为**每多一轮工具调用，就要重读一遍完整上下文**。缓存读从 121K 涨到 146K，把省下的 16K 全吃掉还倒贴。

顺带一个固定成本：插件的 9 个工具定义会进每次请求，实测**每轮多背约 2.4K token**（同一个审计任务，首轮输入从 9,690 变成 12,118）。任务 A 全是小于 16KB 的文件，钩子几乎没触发，这 2.4K 就是纯税。

**二、它自报的 kept_out 是 0%。**

这是最出乎意料的一条。它把每次工具的 `sandbox_bytes` 和 `returned_bytes` 记在 `events` 表里，我直接查了库：

```sql
select sum(sandbox_bytes), sum(returned_bytes)
from events where session_id = 'ses_...';
```

两次测试会话的结果是：

| 会话 | sandbox_bytes | returned_bytes | kept_out |
| --- | --- | --- | --- |
| 任务 A | 11,911 | 11,911 | 0.0% |
| 任务 B | 20,834 | 20,931 | −0.8% |

原因不难想：**省下来的字节发生在 agent 写的脚本内部**。脚本只 print 一张汇总表，它打印的每一个字节都是模型需要的，插件再没有可“截留”的东西。README 里 99.4% 的场景是另一种——agent 直接把 1MB 日志读进来，插件把日志存库、只回几行。我们这两次压根没走到那条路径。

**三、小文件场景是纯亏。**

任务 A 的 15 篇文章都小于 16KB，钩子一次没拦，但每轮都多付 2.4K 固定开销、还多了轮次：输入 +22%、输出 +46%、峰值上下文 +26%。如果你平时干的活就是“读十几个小文件、拼一份报告”，装了它只会更贵。

## 五、它什么时候真的值

把上面的机制倒过来推，结论很清楚：它只在**单次工具输出几十到几百 KB、而你只需要其中一小段**时划算。

``` mermaid
flowchart TD
    Q[一次工具调用] --> Q1{输出超过 16KB 吗}
    Q1 -- 否 --> N[小文件场景 基本是纯亏]
    Q1 -- 是 --> Q2{只需要其中一小段吗}
    Q2 -- 否 --> N2[完整内容都要读 没必要拦截]
    Q2 -- 是 --> Y[值得用 context-mode]
```

- 1MB 构建日志里找那 20 行报错
- 抓一个长网页，只要其中的表格
- 全库 grep 出几千行，只要命中文件的清单
- 读一个几百 KB 的压缩产物，统计其中某类调用

这类场景它自己的 bench 才有 98% 以上的数字，而且是真的省——因为完整输出确实不需要进上下文。反过来，如果你的文件都小、或者你本来就会写脚本做汇总，它的边际收益接近零。

## 六、想自己复现

项目级启用（不要直接装全局，先在一个仓库里试）：

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["context-mode"]
}
```

写进 `.opencode/opencode.json`，然后同一任务跑两遍：

```sh
opencode run --auto --archived --format json "你的任务" > run.jsonl
```

累加 token：

```js
const fs = require('fs');
const steps = fs.readFileSync('run.jsonl', 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l))
  .filter(e => e.type === 'step_finish');
const sum = f => steps.reduce((a, e) => a + f(e.part.tokens), 0);
console.log({
  steps: steps.length,
  input: sum(t => t.input),
  cacheRead: sum(t => t.cache.read),
  output: sum(t => t.output),
});
```

想核对它自报的省字节，用任意 SQLite 客户端打开 `~/.context-mode/projects/<hash>/context.db`，看 `events` 表的 `sandbox_bytes` 与 `returned_bytes`。

一个 Windows 上的坑：它的 shell 工具依赖 Git Bash。我机器上 Git 装在 `D:\MySoftware\Git`，不在 PATH 里，`ctx_doctor` 会报缺失，虽然运行没受影响。

## 七、结论

`context-mode` 真正做的事，不是“帮你省 token”，而是**强制你换一种问法**：不要“把文件读进来再想”，要“写个脚本去问文件”。

这个习惯本身很值钱，也是它省下 59% 新输入的真正原因。但习惯可以自己养，插件只是不给你偷懒的机会；而它为此收的税是每轮 2.4K 的固定开销、加一轮工具往返。小文件场景下这笔账是亏的。

所以我的结论是：**值得知道，不值得默认装。** 等你真的被一份 1MB 的日志喂到上下文爆掉，再装它，那时它才配得上那 99.4%。
