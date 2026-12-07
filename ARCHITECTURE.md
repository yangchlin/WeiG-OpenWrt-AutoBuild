# 目录结构与技术架构

## 1. 双仓职责

```mermaid
flowchart LR
  U["OpenWrt source repositories"] --> C["Menuconfig Catalog"]
  C -->|"index + immutable assets"| W["AutoBuild static web app"]
  W -->|"schema 5 request + pinned Catalog contract"| A["GitHub Actions worker"]
  A --> F["Firmware and 60-day artifacts"]
```

Catalog 是数据层：

- 自动发现 Source/Branch；
- 提取目标/机型、Kconfig 菜单、符号与类型、默认值、依赖和帮助；
- 发布第二至第五版兼容性证据、精选应用及跨源体积观测；
- 提供手动包级探测工具。

AutoBuild 是通用工具层：

- 绑定当前代码分支到相应 Catalog 数据分支；
- 渲染 Catalog、执行通用 Kconfig 意图与兼容性方案；
- 导出第五版完整请求，并按精确提交路由；
- 调用上游构建脚本、收集和发布产物。

Catalog 是数据层，AutoBuild 是通用消费端与构建编排器。AutoBuild 不得复制设备矩阵、种子配置、插件目录、依赖或规则特定的软件包知识。

## 2. 当前目录

```text
WeiG-OpenWrt-AutoBuild/
├─ .github/workflows/          构建路由、Worker、取消、必需检查与网页发布
├─ Shell/                      通用上游与构建适配器
├─ config/build.json           构建端密码、并发与准入配置
├─ config/build.schema.json    构建端配置结构
├─ config/policies/            一份精简的软件包镜像策略
├─ docs/                       中文开发者文档
├─ site/wrt/
│  ├─ config/
│  │  ├─ site.json             公开网页与固件默认配置
│  │  └─ site.schema.json      公开站点配置结构
│  ├─ index.html               静态界面外壳
│  ├─ app.css                  共享响应式样式
│  ├─ app.js                   通用 Catalog 消费端
│  ├─ lib/
│  │  ├─ catalog-loader.js     不可变索引与资产契约加载器
│  │  ├─ catalog-engine.js     Kconfig 与兼容性执行器
│  │  ├─ catalog-schema6.js    拆分式 Catalog 资产读取器
│  │  ├─ site-config.js        共享站点配置校验与适配器
│  │  └─ build-identity.js     共享议题、运行与产物命名
│  └─ data/                    部署身份、翻译、时区与镜像运行时资产
├─ tools/                      准备、校验、请求与部署工具
└─ VERSION                     上海时区项目版本
```

仓库有意不设本地设备树、公开基础配置、生成的软件包页面或每周上游数据同步器。

### 项目配置

克隆者要维护两个职责隔离的配置源：`site/wrt/config/site.json` 是公开网页的唯一配置源，负责品牌、Catalog 地址与选择/加载策略、网页外观、固件默认值和默认构建标识；`config/build.json` 是构建端的唯一配置源，只负责 `password.mode`、`jobs.compile`、`jobs.download` 与 `admission.publicActiveBuilds`。浏览器只读取 `site/wrt/config/site.json`，绝不能读取或部署 `config/build.json`。

在工作树按需编辑对应配置后运行 `node tools/dev-assistant.mjs prepare`；它会校验两份配置并更新构建脚本使用的 `Shell/build-defaults.conf`。配置与 `prepare` 产生的受控输出必须一起提交，生成文件不能反向作为配置源直接编辑。

`site/wrt/config/site.json` 中，`project.displayName` 和 `project.shortName` 只负责页面标题、短品牌和通知展示；`project.repository` 与 `project.blogUrl` 只提供经校验的链接目标，不会改变网关身份、`[build]` 请求协议或 Run/Artifact 标题格式。`catalog.repository`、`catalog.releaseTag`、`catalog.selection` 与既有 `catalog.loading` 调度契约只描述 Catalog 地址、首选项和加载顺序；Source、Branch、Target/Profile、Kconfig、插件、依赖和兼容性事实仍由 Catalog runtime data 负责，不能在项目配置中复制清单或声明高级 Catalog 事实。`ui`、`firmware` 与 `build.defaultTag` 分别提供网页外观、公开固件默认值和网页默认构建标识。

密码模式 `prompt` 由提交者输入，`empty` 明确使用空密码；`secret` 模式必须配置仓库 Secret `DEFAULT_ROOT_PASSWORD`。实际密码不得写入 `config/build.json`、站点文件、构建请求、Issue 或日志。网页翻译的权威源是 `tools/i18n-source.json` 与 `tools/i18n-translations.json`；`site/wrt/data/i18n/` 只保存生成包。公开文案保持中性，不把工具、模型或厂商名称写进公共界面。

`site/wrt` 是完整的静态网页业务源，可独立托管。部署必须保留整个目录及其 `config/`、`data/`、HTML、脚本和样式。配置与受控输出提交后，实际部署要从该 40 位 SHA 的干净检出执行：

```powershell
node tools/prepare-web-deployment.mjs --commit <40位SHA> --branch <dev或main>
```

该命令生成被忽略的 `site/wrt/data/build-meta.json`。部署必须携带与 `site-version.json` 一致的元数据；缺失、非法或陈旧元数据时提交门禁保持禁用。网页发布流程的站点准备阶段只执行 `node tools/stamp-site-version.mjs --check` 和 `prepare-web-deployment`，不在部署现场修改配置。独立托管只改变网页发布位置，不改变构建身份：每个构建请求仍必须对应目标 AutoBuild 仓库的同一提交。Catalog 的 Source、Branch、Target/Profile、插件、Kconfig、依赖和兼容性事实仍全部由 Catalog 提供，AutoBuild 配置不能声明或修改高级 Catalog 事实。

## 3. Catalog 通道与加载

AutoBuild 代码通道绑定到数据分支：

| AutoBuild | Catalog 数据 |
| --- | --- |
| `fix/*` | `catalog-fix` |
| `dev` | `catalog-dev` |
| `staging` | `catalog-staging` |
| `main` | `catalog-data` |

这些是**运行时消费通道**，不是 Catalog 构建目的地。Catalog 代码与生产数据具有独立生命周期：Catalog `main` 只构建 `catalog-candidate`；只有 Catalog 生产门禁才能把该已验证快照晋级为 `catalog-data`。因此 AutoBuild 保持 `main → catalog-data`，运行时永不读取 `catalog-candidate`。这种分离让 Catalog 代码可以进入 `main` 而不隐式改变生产用户，同时 `dev` 与 `staging` 继续消费各自匹配的数据分支。

浏览器先读取 `site/wrt/config/site.json`，再以受限启动并发加载当前菜单、语言分片和软件包镜像投影；其中 `catalog.loading` 控制精选应用、隐藏项、帮助和兼容性证据的低优先级队列。`config/build.json` 只供构建端使用，浏览器永不加载。每项资产都按索引的字节长度与 SHA-256 契约校验；匹配的不可变缓存可复用，提交与自检仍必须等待实际需要验证的资产。预取兼容性证据不等于评估当前选择。

Catalog 自动发现由 Catalog 配置决定。当前策略覆盖：

- OpenWrt：`main` 与 `openwrt-*`；
- ImmortalWrt：`master` 与 `openwrt-*`；
- LEDE：`master` 与 `openwrt-*`；
- 其他登记源：按各自配置。

未来 `openwrt-26.xx`、`27.xx` 及后续分支由 Catalog 自动发现和发布，AutoBuild 无需每周提交源码。Catalog 的每日翻译也从 `index.json` 枚举分支与第六版语言分片，因此新分支不要求修改翻译代码。

## 4. 选择与序列化

精选应用与高级菜单配置都解析为 Catalog 的 `PACKAGE_*` 记录。唯一的状态转换为：

```text
user intent → catalog-engine dependency/select cascade → state map → Kconfig serializer
```

- 布尔与三态只使用合法的 Catalog 状态；
- 字符串、空字符串、字面量 `n`、转义、整数、十六进制以及未知的导入符号保留类型感知的序列化；
- 目标/机型与隐藏默认值由 Catalog 派生，而不是源码特定的 JavaScript 常量；
- 页面绝不携带第二份依赖 JSON；
- `app.js` 中禁止出现具体软件包/规则名称。

高级菜单配置在合成的界面标签 **根级 Kconfig 选项** 下保留无父级的 Catalog `path: []` 记录。该容器与上游的 **全局构建设置** 不同；删除或合并它会使顶层 Kconfig 记录不可达。只有标签是本地界面文本，记录及其语义仍归 Catalog 所有。

第四版紧凑关系资产会在紧凑编解码往返中保留带类型默认值、取值范围、可见性、选项、选择与隐含关系、软件包能力和表达式语法树，并回到同一套规范模型。只有生产者同时声明 `relationsComplete: true` 且 `relationCapabilities` 含 `complete-kconfig-relations-v1`，才表示完整带类型关系图。独立的 `packageClosureComplete: true` 与 `packageClosureCapabilities` 中的 `complete-package-build-closure-v1` 只表示软件包构建闭包完整，绝不能把不完整的带类型关系图提升为完整；证据缺失或有歧义时保持无法判定。

共享运行时必须保留原生 Kconfig 词法边界：布尔默认值 `m` 是合法的带类型源码字面量；注释只在引号外删除；引号外的 `@` 被忽略并记录告警，但普通语法树符号必须保留。只有没有未求值动态预处理、且完整生效源码闭包证明某名称不在完整解析集合中时，才能归类为原生未定义；明确被目标投影过滤且有来源证明的定义才是外部定义，未证明的遗漏保持未解决。未求值的 `$(shell,...)` 与动态赋值会使关系不完整。选择的 `reset if` 作为带类型数据保留，但只有原生 mconf/nconf 在交互式把非 Y 成员切换为 Y 时才清空全局 `S_DEF_USER` 层；静态导入、序列化、Worker 重建及网页不支持的重置交互必须明确为 `unsupported`/`deferred`，不能声称已实现全局重置。

## 5. 兼容性证据

可见性是交互约束，不是原生值有效性规则。隐藏默认值仍然有效；缺失的标量不会被当作已启用值。Worker 重建保留原生机型基线，检查显式覆盖，并保持独立的上游软件包闭包边界。

`compatibility.json.gz` 接受第二至第五版。第二版保留旧有结构；第三版增加精确源码提交、目标范围与失败证据；第四版增加经校验的 `buildDependency` 数据。第五版可以把经显式审查的全局 `preventive` 适用性策略与精确 `evidence` 分开：通配环境仅在失败软件包存在时匹配，而证据仍只记录实际观测到的来源、分支与提交身份。规则使用通用字段：

- `issue`：`file-ownership` 或 `build-failure`；
- `match`：`all-installed` 或 `all-selected`；
- `scope`：具名来源或 `*`，配精确分支或通配模式；
- 一到十六个软件包 ID、可选 Kconfig 条件、适用时的路径，以及证据引用。

执行流程仍为：

```text
evaluateCompatibilityRules
  → deriveCompatibilityPlans
  → applyUserIntent
```

浏览器渲染数据驱动的措辞，在应用建议后保持模态框打开，在用户更改相关状态时重置操作，并要求对强制继续做第二次显式确认。后端不增加冲突锁，也不在软件包源阶段移除软件包。

对于第四版的构建依赖建议，Catalog 反向索引只负责找上游候选，随后必须用候选自身的前向依赖、选择与隐含关系以及软件包提供者关系逐一证明。图规划器只生成最少的用户可控根节点与失败包；共享 `applyUserIntent` 负责派生清理。条件、候选、提供者或边未知时结果为无法判定，不得猜测告警或动作。旧的 `triggerPackages` 只为读取旧兼容数据保留，不驱动新的图决策或计划。

兼容性评估按需进行：只有右下角的 **测试** 控件以及实际的第六版 JSON 生成与下载会评估最终的来源、分支、目标与 Kconfig 状态。页面加载、配置导入、选择器变更、插件变更和菜单配置编辑都不会评估当前选择，也不会打开兼容性弹窗。不可变证据资产可能由既有低优先级队列预取，但该预取不是一次评估。

## 6. 构建请求与 Actions 身份

浏览器导出一份第六版 `build-request.json`，其中包含：

- 精确的 AutoBuild 分支与完整提交；
- 精确的 Catalog 修订版本与源资产契约；
- 来源、分支与 Catalog 构建适配器名称；
- 最小目标/机型身份与语义覆盖；Worker 从精确的 Catalog 原生机型基线重建权威 `.config`；
- 用户标识、固件设置、官方配置补全状态与强制兼容性证据。

编译前 Worker 会对权威 `.config` 做哈希，运行 `make prepare-tmpinfo V=s`，并要求前后哈希相同且真实的 `tmp/.packageinfo` 非空。闭包门禁读取该元数据和上游软件包 Makefile，解析真实依赖与提供者路径；元数据、候选、条件或路径缺失或有歧义时，在编译前失败即拒绝。

默认分支派发器先冻结议题快照，校验精确分支的最新提交，然后在该精确引用上派发 Worker。运行标题与产物绑定到议题：

```text
staging-260810_0857/匿名#161/Generic_x86/64/lede/master/generic
staging-260810_0857-匿名#161-BUILD-LOGS
```

`/cancel` 与准入控制解析同一个议题身份并查询议题作者。非所有者用户按单一时间顺序准入策略，最多允许三个排队或运行中的构建。仓库所有者没有项目级限制，构建任务也不使用取模并发槽位；GitHub 托管的运行器配额仍属外部限制。所有可下载构建产物保留 60 天；内部原始桥接产物只保留一天。

## 7. 包级探测

网页右下角的 **检** 控件会立即打开自检。探测与高级菜单配置使用同一份实时 `menuValues`，并走同一条 `setMenuValue()` → `applyMenuValue()` → Catalog/Kconfig 意图路径。被点击的符号绝不会反向映射为 LuCI 软件包：选择 `PACKAGE_x` 只改变该符号及其前向依赖；选择 `PACKAGE_luci-app-x` 时，只有上游 Kconfig 与软件包关系要求，才会启用 `PACKAGE_x`。探测的 **已选择** 摘要是相对当前来源、分支、目标 Kconfig 基线的一行差异，因此上游默认值在那里被隐藏；溢出内容折叠在 `+N` 之后。结果列表仍然反映完整的实时 Kconfig 状态。常驻策略文案已从工作区移除，改由预览左侧的 **说明** 操作打开。提交只把直接 `packageIntent` 与紧凑的前后对比投影序列化进 Catalog 议题状态令牌。完整的高级菜单配置与官方配置补全状态仍作为本地界面证据；每个探测环境都会从 Catalog 目标/机型选择器和上游官方配置补全重新解析依赖。不存在 `probe-request.json` 文件，也不存在第二套软件包选择模型。

三层软件包名称必须分开：上游 `.config` 使用 `CONFIG_PACKAGE_<name>`，Catalog/Kconfig 模型使用 `PACKAGE_<name>`，闭包校验器使用 `.packageinfo` 与软件包 Makefile 中的真实 `<name>`。虚拟能力只是提供者名称，不得生成 `CONFIG_`/`PACKAGE_` 符号或可选择软件包；所有者自己提供的能力也不得与自身冲突。

控制器消费高级菜单配置序列化的第三版软件包状态，保留基线、直接意图与最终 `m/y` 值，并应用五维 Catalog 环境范围与覆盖率，而不把精选应用编号映射回软件包。界面按固定顺序渲染一个由 Catalog 描述、共享工具提示的深度选择界面：`config-resolve`、`package-compile`、`rootfs-integration`、`firmware-integration`、`boot-smoke`、`runtime-health`、`reboot-validation`。每个矩阵任务：

1. 浅克隆或过滤克隆一个来源与分支；
2. 安装软件包源；
3. 在 Catalog 派生的合法目标/机型上选择一个到八个软件包，自动覆盖时优先 x86/64；
4. 在隐式 `L0` 资产校验后，运行七种通用可选深度之一：L1 官方配置解析、L2 软件包编译、L3 RootFS 集成、L4 一次最终固件集成、L5 上游 qemustart 启动冒烟、L6 运行时健康、L7 重启验证；L2-L7 逐步复用已完成的阶段；
5. 在自动目标 Job 内按顺序尝试配置的回退目标，并记录覆盖率，不把基础设施故障当作软件包故障；
6. 上传标准化证据保留 60 天、完整日志保留 30 天。

议题携带一个第三版压缩状态令牌，而不是上传的请求文件。Catalog 的默认分支网关校验状态哈希、权限和议题身份，然后把 Worker 派发到请求的精确代码通道；Worker 在矩阵创建之前会重新读取同一个议题状态。矩阵最多 256 个任务。所有者可以使用完整的计划并发度而无需项目级上限，其他写入协作者上限为 3，访客不能启动它。来源与分支行只来自 Catalog 索引。证据绝不会自动编辑兼容性规则，只有所有合法环境中 100% 由软件包导致的失败才能成为全局不兼容结论。请求者或写入协作者可以恰好回复 `/cancel`；正常取消先于强制取消。

## 8. 发布身份与晋级

每次 AutoBuild 变更都会运行 `node tools/dev-assistant.mjs prepare`。它会规范化站点字节、写入上海时区的 `VERSION`、同步 `site-version.json`、计算整站 SHA-256，并运行通用检查。`verify` 是只读的。

正常晋级仍是 `dev → staging → main`；Catalog 与 AutoBuild 独立推进，但每个 AutoBuild 通道读取其匹配的 Catalog 数据通道。资产契约发生变化时，先发布 Catalog，再发布匹配的 AutoBuild 通道。

聚焦回归测试：

```powershell
node tools/test-catalog-engine.mjs
node tools/test-build-closure.mjs
node tools/check-all.mjs
```
