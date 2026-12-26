---
title: "Agent、Skill、MCP、Plugin：四个概念的分工与选型"
date: 2026-12-24
modified: 2026-12-24 03:16:59 +08:00
image: /assets/img/blog/og-default.jpg
description: >
  Agent、Skill、MCP、Plugin 经常被放在一起比较，其实它们不在同一层：Agent 是决策循环与权限边界，Skill 是按需加载的程序性知识，MCP 是连接外部系统的协议，Plugin 是用代码扩展宿主行为。这篇用多张关系图、场景时序图和决策树讲清四者的分工、OpenCode 里的真实形态、组合场景与常见误区。
author: author2
comments: true
---

前文[《Skills 机制详解》](/ai/2026-11-05-OpenCode-Skills机制详解/) 讲清了 Skill 怎么按需加载，以及它与 AGENTS.md、命令、Agent 的分工；[《从零开发一个 Agent 实战篇》](/ai/2026-12-15-从零开发一个Agent实战篇/) 用五版代码手写了一个能调工具的循环；[《从零写 MCP 服务器：实战篇》](/ai/2026-11-19-从零写MCP服务器实战篇/) 则把外部能力真正接进了 agent。

这几块都单独看懂了，放到一起还是容易犯迷糊。打开 OpenCode 的配置，`agents`、`skills`、`mcp.servers`、`plugins` 四个块并排出现，看起来像四个同层竞品。于是就有了常见错误：用 MCP server 承载团队的发布流程说明，或者写一个 plugin，只为了告诉 agent 提交前先跑测试。

先把位置摆正：**Agent 是干活的人，Skill 是岗位手册，MCP 是标准插座，Plugin 是改装工作台。**

## 一、先看一张关系图

``` mermaid
flowchart TB
    subgraph H[宿主 Harness]
        A[Agent 决策循环]
        S[Skill 程序性知识]
        P[Plugin 运行时扩展]
        T[内置工具与插件工具]
    end
    U[用户目标] --> A
    A --> S
    A --> T
    A --> M[MCP 客户端]
    M --> E[MCP Server]
    E --> X[外部系统与数据]
    P --> A
    P --> T
```

图中四个角色各回答一个问题：

| 概念 | 回答的问题 | 本质 | 一句话 |
| --- | --- | --- | --- |
| **Agent** | 谁来做、能做什么 | 模型、指令、权限和决策循环 | 干活的人 |
| **Skill** | 这件事具体怎么做 | 按需加载的说明文档与配套文件 | 岗位手册 |
| **MCP** | 用什么接触外部系统 | 连接外部工具、资源与提示的开放协议 | 标准插座 |
| **Plugin** | 宿主本身怎么运行 | 在宿主进程里执行的扩展代码 | 改装工作台 |

它们可以互相引用：Plugin 能注册新工具，MCP server 可以携带 Skill，Skill 的正文可以指示 agent 调用某个 MCP 工具。这些组合不改变分层，判断需求该落在哪一层，要看它真正解决的是什么问题。

## 二、Agent：负责“谁来做”，也负责权限边界

最朴素的定义：Agent 是一个围绕目标反复执行“请求模型 → 看工具结果 → 决定下一步”的循环。在[《从零开发一个 Agent 实战篇》](/ai/2026-12-15-从零开发一个Agent实战篇/) 里，这个循环用不到一百行标准库 Python 就写出来了：模型返回 `tool_calls`，程序执行后把结果塞回 `messages`，继续下一轮，直到模型不再要工具或者撞到步数上限。

把这个循环画出来是这样：

``` mermaid
flowchart TD
    G[用户目标] --> M[请求模型]
    M --> D{要调用工具吗}
    D -- 是 --> T[执行工具]
    T --> R[结果写回对话]
    R --> M
    D -- 否 --> F[给出最终回答]
```

放进完整架构里看，决策循环只是核心的一层；感知与理解、执行、记忆、模型层和外部工具共同支撑它：

![AI Agent 完整架构全景图：感知与理解、决策与规划、行动执行、记忆系统、模型层与外部工具](/assets/img/blog/ai-agent-architecture.webp)

工程里的 Agent 还要多一层：它是一个**角色配置**。系统提示、可用工具、模型、权限、步数预算，以及能不能再启动子 agent，共同决定了“这个 agent 是谁、能做什么”。

在 OpenCode 里，agent 定义在 `.opencode/agents/<name>.md` 或配置文件的 `agents` 下，常用字段有 `mode`（`primary`、`subagent`、`all`）、`model`、`permissions`、`steps`，正文就是它的系统提示。内置了 Build、Plan、General、Explore 几个角色；子代理运行在全新的子会话里，后台执行，完成后把报告回传给父会话。

一个只读代码审查子代理可以这样写：

``` markdown
---
description: 只读审查代码改动，按严重级别列出问题
mode: subagent
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

审查当前改动，按严重级别列出问题和文件行号，不要修改文件。
```

**什么时候需要单独定义一个 Agent？** 看四个问题：

- **权限要不要不同**：只读审查、只能查某个目录、只允许调某几类工具。
- **上下文要不要隔离**：一次探索要翻几十个文件，不该把主会话的窗口灌满。
- **模型和成本要不要不同**：简单探索交给便宜模型，主任务用强模型。
- **要不要并行**：几个互不依赖的方向同时查，各自返回结论。

如果一个都不占，只是想换一种说话风格，改系统提示或项目指令就够了。每多一个 agent，就多一份上下文搬运和失败点；多 agent 不是默认升级项。

至于“这件事到底该不该用 Agent”，判断标准更靠前：**下一步动作是否取决于刚刚观察到的结果？** 排查未知 bug、调研陌生代码、做跨文件重构，属于这一类。步骤早已固定的事情——批量重命名、按模板生成文件、格式检查——交给脚本更便宜也更可靠。

## 三、Skill：把“做事方法”从提示词里拿出来

系统提示越写越长时，最自然的冲动是什么都往里塞：发布流程、代码规范、查询注意事项、领域术语。问题是，大部分规则和当前任务无关，却每一轮都在占用上下文。

Skill 就是来解决这个矛盾的：平时只把名字和一句描述告诉模型，等模型判断用得上，再把完整正文加载进来。

它的加载过程是逐层展开的：

``` mermaid
flowchart TB
    subgraph L1[第一层 启动时常驻]
        A[ID 名称 一句话描述]
    end
    subgraph L2[第二层 命中任务后加载]
        B[SKILL.md 正文流程]
    end
    subgraph L3[第三层 按需读取或运行]
        C[scripts 检查脚本]
        D[references 参考资料]
        E[templates 模板]
    end
    A -- 描述匹配当前任务 --> B
    B -- 指引按需调用 --> C
    B --> D
    B --> E
```

在 OpenCode 中，一个 skill 是一个目录：`SKILL.md` 带有 `name` 和 `description`，旁边可以放 `scripts/`、`references/`、模板。技能放在 `.opencode/skills/<id>/SKILL.md` 或 `~/.config/opencode/skills/`，也可以通过配置里的 `skills` 数组指向本地目录或 HTTP 目录。模型平时只看得到 ID、名字和 description；需要时调用 `skill` 工具，OpenCode 检查当前 agent 的 `skill` 权限，再把正文追加进对话。正文提到的配套文件不会自动读入，agent 按指引再去读或运行。

这个博客仓库里就有两个现成的 skill：`blog-publish` 固化了发布流程，`site-customize` 固化了改站点样式与功能时的约束。它们的 `SKILL.md` 不长，但每一条都来自踩过的坑。抽出最小的骨架大概是这样：

``` markdown
---
name: 发布博客
description: 发布或修改 Knight's Blog 文章时使用：检查 front matter、运行校验脚本、精确暂存、等待构建并验证线上
---

1. 读取目标文章，核对 front matter 的日期、modified、description 与封面图。
2. 运行 check-post.js，确认输出 CHECK PASSED。
3. 提交前展示改动与提交信息，得到明确同意后再操作。
4. 只按精确路径 git add 文章文件，推送后等待 Pages 构建并验证线上页面。
```

**Skill 适合放什么：**

- 重复出现的多步工作流：发布、排查、重构、上线。
- 团队的约定与检查清单：命名、目录结构、提交前要跑哪些命令。
- 领域知识与术语：某个内部 API 的用法、业务规则怎么理解。
- 配套脚本和模板：把“先跑这个检查再看输出”的经验一起打包。

**Skill 不适合放什么：**

- 需要读写外部系统的能力，那是 MCP 或工具的事。
- 必须绝对执行的硬规则。Skill 本质上是给模型的指令，**没有强制力**。写进 `SKILL.md` 的“禁止提交”可能被模型忽略；要强制执行，靠的是权限规则（`allow`、`ask`、`deny`）、宿主钩子（Plugin），或者流程外的 CI 与分支保护。
- 两句话就能说清的偏好。放进常驻指令或 `AGENTS.md` 更直接。

另外，Skill 会过期。一份还在教旧流程的技能比没有更糟，因为它会被模型当作权威。把技能当代码一样维护，定期删减，比不断往里加规则更重要。

## 四、MCP：把外部系统接成 Agent 的能力

如果 Skill 解决的是“知道怎么做”，MCP 解决的是“真的够得着”。

MCP 是一个开放协议，不是运行时，也不是模型。Host（比如 OpenCode）内置 MCP 客户端，按配置连接本地 stdio 或远程 Streamable HTTP 的 MCP Server；Server 向 Host 暴露三类能力：**tools**（可调用的操作）、**resources**（可读取的数据）、**prompts**（提示模板），初始化时还可以返回 instructions。远程服务器通常走 OAuth 登录，OpenCode 支持按工具粒度配置权限，也能把工具按 server 分组交给 Code Mode。

把这条链路摆开：

``` mermaid
flowchart TB
    A[Agent 决策循环] --> C[MCP 客户端]
    C -->|stdio 或 Streamable HTTP| S
    subgraph S[MCP Server]
        X[tools 可执行操作<br/>resources 可读数据<br/>prompts 提示模板<br/>instructions 使用说明]
    end
    S -->|返回工具结果与数据| C
    S --> E[外部系统 GitHub 数据库 工单 日历]
```

一个最小配置长这样：

``` jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "context7": {
        "type": "remote",
        "url": "https://mcp.context7.com/mcp"
      }
    }
  }
}
```

**什么时候该用 MCP：**

- **要接触实时数据或外部动作**：GitHub 的 PR 和 issue、监控告警、工单、数据库、日历、聊天工具。
- **需要认证与隔离**：把 token 和网络连接放在 MCP server 里，而不是直接塞给模型。
- **同一能力要被多个客户端复用**：写一次 MCP server，OpenCode、Claude、Cursor 等都能接。这也是它和 Plugin 最直接的区别之一。

**什么时候不该用：**

- 只是想告诉 agent 一套流程，那是 Skill。
- 只是仓库内一次性小工具，一个命令行脚本可能更省事。
- 能力和宿主生命周期深度绑定：监听会话事件、改 UI、注册新 provider，这些是 Plugin 的地盘。

MCP 不是免费的。每个 server 都会带来工具定义，工具越多，模型选错的概率越高，上下文也越挤；认证、网络超时、服务器可用性都是实打实的运维问题。还有一条容易被忽略：远程 server 返回的 instructions 会进入系统提示，它应该像代码依赖一样被信任审查。只连必要的 server，优先选维护活跃的官方实现，按工具收窄权限，是比“多接几个总没错”更稳的默认策略。

MCP 协议本身也在长大：2026 年 7 月的修订把核心做成了无状态，并重做了任务扩展；OpenCode 已经能识别通过 `io.modelcontextprotocol/skills` 扩展提供的 Skill，显示为 `<server>:<skill>`。边界会继续融合，但选型问题没变：你缺的是外部连接，还是仅仅缺一份说明？

## 五、Plugin：直接修改宿主行为

Skill 和 MCP 都在宿主给定的规则里工作；Plugin 改的是规则本身。

OpenCode 的 plugin 是运行在 OpenCode server 里的代码扩展。一个包可以分成 server、TUI、GUI、RPC 几种 part；server 部分能注册新工具、挂生命周期钩子、添加集成和命令、增加 agent 与 provider。放到 `.opencode/plugins/` 下会自动加载，也可以做成 npm 包，写进配置的 `plugins` 数组。

一个包内部的几种 part 分别插在宿主的这些位置：

``` mermaid
flowchart LR
    P[Plugin 包] --> S[server part]
    P --> T[tui part]
    P --> G[gui part]
    P --> R[rpc part]
    S --> X[钩子 工具 命令 Agent Provider 集成]
    T --> TI[终端界面]
    G --> GI[图形界面]
    R --> REMOTE[远程调用]
```

这种 server 加多客户端的结构，在界面上就是同一套会话可以同时出现在终端和浏览器里：

![OpenCode 终端界面：Build Agent 正在执行任务，底部显示模型与命令入口](/assets/img/blog/opencode-tui.jpg)

![OpenCode Web 界面：左侧会话，右侧改动审查](/assets/img/blog/opencode-web.jpg)

一个最小骨架：

``` ts
import { Plugin } from "@opencode/plugin"

export default Plugin.define({
  id: "deploy-notifier",
  async setup(ctx) {
    await ctx.storage.set("loaded", true)
  },
})
```

真正的工作在 `setup` 里：挂钩子、注册工具、接入外部服务。

**什么时候需要 Plugin：**

- **需要宿主生命周期钩子**：会话结束发通知、工具调用前后做审计、拦截某类行为。
- **新工具依赖宿主内部上下文**：需要 session、workspace、配置或事件，而不只是一个外部 API。
- **要扩展宿主本身**：新的 provider、命令、面板、集成。
- **要作为 npm 包分发整套扩展**。

**什么时候不需要：**

- 只是想让 agent 连上外部服务，而且希望跨客户端复用：优先 MCP。
- 只想教它一套做事方法：Skill。
- 只是想定义另一个角色：Agent。

Plugin 的代价是信任。它运行在宿主进程里，拥有很高权限，也能看到会话内部数据；同时插件 API 会随宿主升级变化，OpenCode 从 V1 到 V2 的插件 API 就有破坏性变更。把插件当依赖来管理：固定版本、测试升级、只装可信来源。

最后要澄清一个高频混淆：**“Plugin”在不同宿主里指的不是同一层东西。** OpenCode 的 plugin 是运行时扩展代码；Claude Code 生态里的 plugin 更像一个**分发打包单位**，一个包里可以同时带 commands、subagents、skills、hooks 甚至 MCP server 配置；更早的 ChatGPT plugins 则是另一套第三方工具接入。听到“写个 plugin”时，先确认是哪个宿主、说的是运行时扩展还是打包格式，否则讨论很容易不在一个频道上。

| 语境 | “Plugin”指什么 | 包含什么 | 关键差别 |
| --- | --- | --- | --- |
| **OpenCode** | 运行在宿主进程里的扩展代码 | server、TUI、GUI、RPC 等 part；可挂生命周期钩子、注册工具与 Provider | 改的是宿主行为，紧贴运行时 |
| **Claude Code 生态** | 扩展的分发打包单位 | commands、subagents、skills、hooks，甚至 MCP 配置 | 更像一个可安装的“扩展套装” |
| **早期 ChatGPT plugins** | 第三方工具接入机制 | 工具描述与外部 API 接入 | 2023 年的独立概念，已不是今天讨论的同一层东西 |

## 六、放进同一个场景里看

单看定义容易记住，混在一起用才见真章。四个典型场景放进同一张表，各自的分工一目了然：

| 场景 | Agent | Skill | MCP | Plugin |
| --- | --- | --- | --- | --- |
| **发布博客** | 主会话推进对话、检查改动 | `blog-publish` 规定发布流程与自检 | GitHub server 查询 Actions 构建状态 | 空闲时发通知，或拦截未验证的提交 |
| **查生产数据库** | 只读 `data` 子代理隔离上下文与权限 | 写明表结构、查询规范和结果解读 | 提供只读查询工具并保管凭据 | 记录审计日志或拦截敏感表 |
| **代码审查** | `reviewer` 子代理只读、独立上下文 | 审查清单与严重级别标准 | GitHub server 读取 PR diff 并发评论 | 子任务完成时汇总通知 |
| **固定周报** | 通常不需要，脚本即可 | 需要判断与取舍时才写 | 要拉 Jira 或 GitHub 动态数据时才接 | 通常不需要 |

工具按需加，不是凑齐四个才叫工程：这个博客的日常发布靠本地脚本和 git 就能跑完；固定周报本质上是一个脚本或 workflow，只有当需要拉动态数据并判断哪些事项值得写时，才考虑加 MCP 和 Skill。

以“查一下昨天订单量”为例，一次完整的协作时序是这样的：

``` mermaid
sequenceDiagram
    actor U as 用户
    participant A as 主 Agent
    participant M as MCP Server
    participant D as 生产数据库
    U->>A: 查一下昨天订单量
    A->>A: 加载 data-query 技能
    A->>A: 按只读规范组织查询
    A->>M: 调用只读查询工具
    M->>D: 执行只读 SQL
    D-->>M: 返回查询结果
    M-->>A: 返回汇总数据
    A-->>U: 给出结论与查询说明
```

## 七、五个常见误区

1. **把 Skill 当迷你 Agent。** Skill 没有独立会话和循环，加载后只是当前 agent 上下文里的一段指令；它能不能执行，取决于当前 agent 的工具和权限。
2. **把 MCP 当工具清单。** 它是一套协议，除 tools 外还有 resources、prompts、instructions，甚至 skill；Host 如何暴露和限制这些能力，同样重要。
3. **把 Plugin 和 MCP 当替代品。** 区别在于复用范围和与宿主的耦合度：MCP 跨客户端、跨进程；Plugin 在宿主进程内、贴着生命周期。Plugin 可以加工具，MCP server 可以发 Skill，Claude Code 的 plugin 还能打包 MCP 配置——那是打包和部署方式的融合，不是同一层。
4. **多建 Agent 等于更强。** 子代理会消耗更多 token 和时间，还会丢失父会话的隐性上下文；每个子任务都得写成自包含的描述。默认一个主 Agent 加工具和 Skill，只在权限、上下文、模型或并行确有需要时再拆。
5. **把 Skill 当强制规则。** 提示词不是权限。真正的安全边界是权限规则、宿主钩子、沙箱和 CI 硬检查，Skill 只负责把方法讲清楚。

## 八、一张选型清单

把上面的判断压缩成一张决策树，先定位需求属于哪一层：

``` mermaid
flowchart TD
    Start[新需求] --> Q1{步骤固定无分支}
    Q1 -- 是 --> R1[脚本或 workflow]
    Q1 -- 否 --> Q2{要改宿主行为}
    Q2 -- 是 --> R2[Plugin]
    Q2 -- 否 --> Q3{要连实时外部系统}
    Q3 -- 是 --> R3[MCP Server]
    Q3 -- 否 --> Q4{要隔离角色 权限 上下文}
    Q4 -- 是 --> R4[Agent 或 subagent]
    Q4 -- 否 --> Q5{缺可复用的方法}
    Q5 -- 是 --> R5[Skill]
    Q5 -- 否 --> R6[主 Agent 加工具即可]
```

实际场景往往同时命中多层：先按最稀缺的约束选主干，再补其余层。例如只读查库先用 MCP 解决连接，再按需补 Skill 和只读子代理。展开来说就是下面六条：

1. **步骤固定、没有分支？** 写脚本或 workflow，不要让模型每次重新决定。
2. **只是“按我们的方法做”？** 写成 Skill。description 写触发场景，正文写流程，检查脚本放旁边。
3. **要读写实时外部系统？** 用 MCP。优先现成、维护活跃的 server，只连需要的，最小权限。
4. **要不同角色、权限、模型、上下文隔离或并行？** 定义单独的 Agent 或 subagent。否则一个主 Agent 就够了。
5. **要改宿主行为、挂钩子、加 UI 或 Provider？** 写 Plugin。只用可信来源，并测试宿主升级。
6. **同一个能力要给多个客户端用？** 优先 MCP；只服务单一宿主且需要宿主内部上下文时，才选 Plugin。

回到开头那句话：**Agent 决定谁来做，Skill 决定怎么做，MCP 决定用什么做，Plugin 决定宿主怎么运转。** 它们不是四个互斥选项，而是一张分层地图。配置越复杂，越该先定位问题在哪一层；定位准了，往往不用新建 agent，也不用写 plugin，只需要一份 skill 或一条权限规则。

相关阅读：[《Skills 机制详解》](/ai/2026-11-05-OpenCode-Skills机制详解/)、[《MCP 协议详解》](/ai/2026-11-05-MCP协议详解/)、[《从零写 MCP 服务器：实战篇》](/ai/2026-11-19-从零写MCP服务器实战篇/)、[《从零开发一个 Agent 实战篇》](/ai/2026-12-15-从零开发一个Agent实战篇/)、[《OpenCode 介绍与手把手入门教程》](/ai/2026-11-05-OpenCode入门教程/)。
