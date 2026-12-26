---
title: "PlantUML 语法教程"
date: 2026-12-25
modified: 2026-12-25 05:02:00 +08:00
image: /assets/img/blog/og-default.jpg
description: >
  用文本写 UML：本站支持的 PlantUML 图表工具语法速查与在线渲染示例，覆盖顺序图、类图、活动图、部署图、用例图、状态图、ER 图及思维导图、甘特图、JSON、YAML 等扩展图表。
author: author2
comments: true
---

[PlantUML](https://plantuml.com/) 是一个“用文本画 UML 图”的工具：像写代码一样写下结构描述，浏览器就能渲染成顺序图、类图、活动图、状态图等。本文的所有示例**都会真实渲染**——在每个示例开头写三个反引号加 `plantuml`（或者别名 `puml`），再写图的描述即可。

本站已内置 PlantUML 支持，特性：

- 写作时用 `plantuml` 或 `puml` 围栏，无需插件；
- 页面打开或翻页导航后按需渲染，图靠近视口才开始请求；
- 宽图窄屏时横向滚动，不把文字缩到看不清；
- 白底图表卡片，暗色模式下依然可读；
- 优先请求 `plantuml.com`，网络异常时自动切换 `kroki.io`；
- 语法写错或服务不可用时显示错误提示，并保留源码方便修改。

## 顺序图

描述对象之间的消息往来，最常用的 UML 图之一：

```plantuml
@startuml
title 顺序图：提交订单
autonumber

actor "用户" as User
participant "API 网关" as API
participant "订单服务" as Order
database "数据库" as DB

User -> API: 提交订单
activate API
API -> Order: 创建订单
activate Order
Order -> DB: INSERT order
DB --> Order: 返回订单号

alt 库存充足
    Order --> API: 创建成功
else 库存不足
    Order --> API: 创建失败
end

API --> User: 返回结果
deactivate Order
deactivate API

note right of User: 支持中文、激活条与自动编号
@enduml
```

- `->` 实线消息，`-->` 虚线返回；
- `activate` / `deactivate` 画激活条；
- `alt 条件 ... else ... end` 画分支，循环用 `loop ... end`；
- `autonumber` 自动给消息编号，`note right of` 添加注释。

## 类图

```plantuml
@startuml
title 类图：订单模型

interface Repository {
  +save(entity): void
  +findById(id): Entity
}

abstract class BaseEntity {
  #id: String
  #createdAt: DateTime
  +getId(): String
}

class Order {
  -status: String
  -amount: BigDecimal
  +pay(): boolean
}

class OrderItem {
  -quantity: int
  -price: BigDecimal
}

class OrderRepository

enum OrderStatus {
  CREATED
  PAID
  CANCELLED
}

Repository <|.. OrderRepository
BaseEntity <|-- Order
BaseEntity <|-- OrderItem
Order "1" *-- "many" OrderItem : 包含
Order --> OrderStatus : 状态
@enduml
```

关系符号：`<|--` 继承、`<|..` 实现、`*--` 组合、`o--` 聚合、`-->` 依赖；成员前的 `+` / `-` / `#` 分别对应 public / private / protected。

## 活动图

```plantuml
@startuml
title 活动图：审批流程

start
:提交申请;
if (金额大于阈值?) then (是)
  :主管审批;
  if (通过?) then (通过)
    :财务复核;
  else (驳回)
    :退回申请人;
    stop
  endif
else (否)
  :自动通过;
endif
:归档;
stop
@enduml
```

- `start` / `stop` 表示起点和终点；
- `:动作;` 写一个动作节点；
- `if (条件?) then (标签) ... elseif ... else ... endif` 写分支；
- 循环用 `while ... endwhile`，并行用 `fork ... fork again ... end fork`。

## 组件图与部署图

```plantuml
@startuml
title 部署图：博客服务

package "前端" {
  component "Web 前端" as Web
}

node "应用服务器" {
  component "API 服务" as API
  component "任务调度" as Job
}

database "PostgreSQL" as PG
cloud "对象存储" as OSS

Web --> API : HTTPS
API --> PG : JDBC
Job --> OSS : 上传
API ..> Job : 触发
@enduml
```

常见元素：`component` 组件、`node` 节点、`database` 数据库、`cloud` 云服务、`package` 包；箭头标签可以直接写协议或说明。

## 用例图

```plantuml
@startuml
title 用例图：博客系统
left to right direction

actor "用户" as User
actor "管理员" as Admin

rectangle "博客系统" {
  usecase "浏览文章" as UC1
  usecase "搜索文章" as UC2
  usecase "评论" as UC3
  usecase "审核评论" as UC4
}

User --> UC1
User --> UC2
User --> UC3
UC3 .> UC1 : include
Admin --> UC4
UC4 .> UC3 : extend
@enduml
```

`actor` 定义角色，`rectangle` 定义系统边界，`usecase` 定义用例；`.>` 加标签可以表示 `include` 或 `extend` 关系。

## 状态图

```plantuml
@startuml
title 状态图：订单生命周期

[*] --> Pending
state "待支付" as Pending
state "已支付" as Paid
state "已发货" as Shipped
state "已完成" as Done
state "已取消" as Cancelled

Pending --> Paid : 支付成功
Pending --> Cancelled : 超时或取消
Paid --> Shipped : 商家发货
Shipped --> Done : 确认收货
Done --> [*]
Cancelled --> [*]

state Paid {
  [*] --> Reviewing
  state "待风控审核" as Reviewing
  state "审核通过" as Approved
  Reviewing --> Approved : 审核通过
  Approved --> [*]
}
@enduml
```

`[*]` 表示初始或终止状态；状态名有空格或中文时，用 `state "显示名" as Alias` 再配合别名写转移更稳。状态内部也可以继续嵌套子状态。

## ER 图

```plantuml
@startuml
title ER 图：博客模型

entity "用户" as User {
  * id : bigint <<PK>>
  --
  name : varchar
  email : varchar
}

entity "文章" as Post {
  * id : bigint <<PK>>
  --
  title : varchar
  author_id : bigint <<FK>>
}

entity "评论" as Comment {
  * id : bigint <<PK>>
  --
  content : text
  post_id : bigint <<FK>>
}

User ||--o{ Post : 撰写
Post ||--o{ Comment : 拥有
User ||--o{ Comment : 发表
@enduml
```

基数符号：`||` 恰一、`o|` 零或一、`}o` 零或多、`|{` 一或多；`<<PK>>`、`<<FK>>` 只是字段上的标记文本。

## 思维导图

```plantuml
@startmindmap
* 根节点
** 分支一
*** 子节点 A
*** 子节点 B
** 分支二
*** 子节点 C
@endmindmap
```

`@startmindmap` 用缩进层级表达结构：`*` 是根节点，每多一个 `*` 表示下一层。

## 甘特图

```plantuml
@startgantt
title 项目排期
Project starts 2026-12-01

[需求分析] lasts 5 days
[开发] lasts 10 days
[开发] starts at [需求分析]'s end
[测试] lasts 5 days
[测试] starts at [开发]'s end
@endgantt
```

`lasts N days` 设置工期，`starts at [任务]'s end` 设置前置依赖。

## JSON 与 YAML

PlantUML 也能把结构化文本渲染成层级图：

```plantuml
@startjson
{
  "service": "blog",
  "features": ["plantuml", "mermaid"],
  "enabled": true
}
@endjson
```

```plantuml
@startyaml
service: blog
features:
  - plantuml
  - mermaid
enabled: true
@endyaml
```

## Salt 线框图

```plantuml
@startsalt
{
  Just a test
  {
    "用户名" | "输入框"
    "密码"   | "******"
    [确定] | [取消]
  }
}
@endsalt
```

Salt 适合画简单的界面线框和表单布局，表格用 `|` 分列。

## Timing 时序图

```plantuml
@startuml
title 时序图：信号变化

robust "Web 服务器" as Web
concise "用户" as User

@0
User is 空闲
Web is 空闲

@100
User is 请求
Web is 处理中

@200
Web is 空闲
@enduml
```

`robust` / `concise` 定义信号线，`@数字` 表示时间点，`对象 is 状态` 表示该时刻的状态。

## 样式与宏

```plantuml
@startuml
!define BRAND KnightBlog

skinparam backgroundColor #FFFFFF
skinparam defaultFontName "Microsoft YaHei"
skinparam rectangleBackgroundColor #EFF6FF
scale max 800 width

title BRAND PlantUML 指令与样式测试
caption 测试 caption

legend right
  图例：验证指令与样式块
endlegend

note as N1
  注释块测试
  <b>加粗</b> 与 <color:#DC2626>颜色</color>
end note

rectangle "主体" as R
R --> N1 : 注释关联
@enduml
```

常用指令：`title` 标题、`caption` 副标题、`legend ... endlegend` 图例、`skinparam` 样式、`scale` 缩放、`!define` 宏定义；`note as 名字 ... end note` 可以写富文本注释。

## 中文、注释与特殊字符

```plantuml
@startuml
' 单行注释
/' 多行注释块 '/

title 注释 中文与特殊字符

participant "A & B <服务>" as AB
note right of AB
  文本包含：
  - 中文引号“测试”
  - 冒号: 分号; 括号()
  - 箭头 -> 与 <-
end note
AB --> AB : 自调用
@enduml
```

`'` 开头的行是单行注释，`/' ... '/` 是块注释；中文参与者、中文标签、特殊字符放双引号里更稳。

## 一些小技巧

- **中文完全可用**：参与者、类名、状态、标签都可以直接写中文；带空格或特殊符号的标签加双引号。
- **`plantuml` 与 `puml`**：两种代码围栏都支持，选一种保持全文统一即可。
- **一图一意**：一个代码块只放一张图；不支持 `newpage` 多页，也不支持多个 `@startuml` 拼在一个块里。
- **外部引用限制**：出于安全考虑，`!include`、`!includeurl`、`!import`、`!importurl` 等读取外部文件或网络的指令会被拒绝。
- **源码上限**：单个代码块最多 256 KiB；单次渲染超时 20 秒，输出上限 8 MiB。
- **出错不丢源码**：语法错误会在图的位置显示错误原因，并保留原始代码块，方便直接修改。
- **样式别过度**：默认配色已经足够清晰；确需调整时，用 `skinparam` 或 `!define` 统一管理。

## 注意事项

- PlantUML 在**浏览器端**通过公共渲染服务生成 SVG；图表源码会发送到 `plantuml.com`（失败时切换 `kroki.io`），敏感图表请先脱敏。
- 没有网络或两个公共端点都不可用时，图会显示错误提示和源码，不会白屏。
- 文章同步到 RSS 阅读器或搜索引擎快照时，看到的是普通 `plantuml` 代码块。
- 思维导图、甘特图、JSON、YAML、Salt、Timing 等扩展图依赖服务端的 PlantUML 版本；如果某类图不渲染，先检查服务端返回的错误信息。
- 图在深色模式下放在白色卡片中显示，这是为了保持 PlantUML 默认白底 SVG 的可读性。

## 参考

- [PlantUML 官方网站](https://plantuml.com/)
- [Sequence Diagram](https://plantuml.com/sequence-diagram)
- [Class Diagram](https://plantuml.com/class-diagram)
- [Activity Diagram](https://plantuml.com/activity-diagram-beta)
- [Deployment Diagram](https://plantuml.com/deployment-diagram)
- [Use Case Diagram](https://plantuml.com/use-case-diagram)
- [State Diagram](https://plantuml.com/state-diagram)
- [ER Diagram](https://plantuml.com/er-diagram)
- [Mind Map](https://plantuml.com/mindmap-diagram)
- [Gantt Diagram](https://plantuml.com/gantt-diagram)
- [JSON / YAML](https://plantuml.com/json)
