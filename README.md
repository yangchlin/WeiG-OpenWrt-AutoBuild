# WeiG-OpenWrt-AutoBuild

在线 OpenWrt 定制器与 GitHub 自动化编译工具。浏览器直接从 [WeiG-OpenWrt-Menuconfig-Catalog](https://github.com/weigefenxiang/WeiG-OpenWrt-Menuconfig-Catalog) 读取来源、分支、目标/机型、Kconfig、精选应用、软件包体积观测和兼容性规则；本项目不再自带第二份设备库、种子配置或插件库。

- 定制器：[Weige Share](https://www.weigshare.com/wrt/)
- 构建仓库：[WeiG-OpenWrt-AutoBuild](https://github.com/weigefenxiang/WeiG-OpenWrt-AutoBuild)
- 数据仓库：[WeiG-OpenWrt-Menuconfig-Catalog](https://github.com/weigefenxiang/WeiG-OpenWrt-Menuconfig-Catalog)

## 使用方法

1. 依次选择 **来源 → 分支 → 目标系统 → 子目标 → 机型**。
2. 通过精选应用或高级菜单配置修改配置。N/M/Y、依赖、默认值与可见性都来自当前 Catalog 的 Kconfig。
3. 选择 **提交云编译 → 下载请求并打开 GitHub**，只上传生成的 `build-request.json`，然后创建议题。
4. 在 **固件下载** 流程中打开已完成的运行，从页面底部下载固件与附带产物。

页面还支持导入 `build-request.json`、`.config` 与 `config.buildinfo`。第六版请求会按 Catalog 的机型基线加上语义化覆盖项重建权威配置；**官方配置补全**默认关闭，只有显式开启时才在重建之后做可选规范化。

配置检查只在你点 **测试** 或生成构建请求时执行，导入时不执行。数值与字符串选项使用带类型的控件，并遵循与推荐一致的 Kconfig 约束。无效的赋值可以在不启用其他镜像格式的情况下删除；仍未确定或有歧义的改动需要你自己决定。应用建议后请重新点 **测试**，再从已部署的页面重新导出请求；重跑旧请求仍然沿用当时固定的 Worker 代码。

Worker 会按上游 `.packagedeps` 校验构建兼容性，该文件由 GNU Make 在无配方适配器中展开；`.packageinfo` 提供具体的软件包与源码身份，不存在第二份手工推断的编译图。源码编译不要求安装输出包，被禁用的多提供者边也不会被误判为未解析依赖。构建日志产物包含 `package-info.txt.gz`、`package-deps.mk.gz` 以及配置与图证据，便于离线诊断；通过这项检查不等于固件一定能编译成功。

大规模导入会复用快照内建的依赖索引，并在按序处理 Kconfig 意图之间让出主线程。加载期间显示统一的进度提示并锁定配置控件，但仍可滚动；必填选择弹窗保持可用，导入失败会恢复上一个工作区，完成或出错后解除锁定。导入仍然不会自动打开兼容性建议。

## 克隆与项目配置

新的 Catalog 快照还会固定软件包源的地址、方式、选项与提交。Worker 通过上游工具安装这些精确的软件包源，而不是静默跟随更新的软件包源分支。测试与导出都会校验真正序列化后的配置；推荐会先更新同一份生效状态再导出。第六版兼容性偏好使用共享规划器，同时仍支持旧版 Catalog 结构与历史配置导入。这些检查不保证编译一定成功，也不构成通用的依赖门禁。

克隆后要维护两个职责分离的配置源：

- `site/wrt/config/site.json` 是公开站点的唯一配置源，包含品牌、Catalog 地址与选择/加载策略、网页外观、固件默认值和默认构建标识；浏览器只读这一个文件。
- `config/build.json` 是构建端的唯一配置源，只包含密码模式、`jobs.compile`、`jobs.download` 与 `admission.publicActiveBuilds`；它留在仓库根目录，浏览器绝不能读取，也不能作为静态站点内容部署。

编辑对应文件后，在工作区运行 `prepare`，并把配置与 `prepare` 产生的受控输出一起提交：

```powershell
node tools/dev-assistant.mjs prepare
```

`prepare` 会校验两个配置源并更新构建脚本使用的 `Shell/build-defaults.conf`；生成文件不是配置源，不能直接编辑。字段边界如下：

| 配置位置 | 可配置内容 | 边界 |
| --- | --- | --- |
| `site/wrt/config/site.json` → `project` | `displayName`、`shortName`、仓库地址与博客地址 | 只影响展示与链接目标；网关身份、`[build]` 请求协议、运行与产物标题格式保持不变 |
| `site/wrt/config/site.json` → `catalog` | Catalog 仓库、发布标签、来源/分支偏好、首选目标选择器与加载队列 | Catalog 仍然是来源、分支、目标/机型、软件包、Kconfig 与兼容性事实的权威；这里不维护任何清单 |
| `site/wrt/config/site.json` → `ui` | 默认语言与配色模式 | 只控制网页的初始外观 |
| `site/wrt/config/site.json` → `ui.applicationCountAdvisory` | 可选的附加应用告警阈值（默认超过 6 个/10 个） | 只是非阻断提醒，不是体积估算或构建门禁；不计入原生内置项、M 与自动依赖 |
| `site/wrt/config/site.json` → `firmware` | 局域网地址、时区、主题、NTP 与软件包镜像 | 只提供公开固件默认值；敏感信息不得写在这里 |
| `site/wrt/config/site.json` → `build` | 默认构建标识 `defaultTag` | 只提供网页默认值，不能绕过请求校验 |
| `config/build.json` → `password` | `mode` 取 `prompt`、`empty` 或 `secret` | 只由构建端读取；不是网页设置 |
| `config/build.json` → `jobs` | `compile` 与 `download` 的并发（`auto` 或整数） | 只控制构建端并发，不能改变请求语义 |
| `config/build.json` → `admission` | `publicActiveBuilds` | 只控制公开构建的准入上限 |

密码模式为 `prompt` 时由提交者提供密码，`empty` 表示明确要求空密码，`secret` 要求仓库密钥 `DEFAULT_ROOT_PASSWORD`。任何情况下都不要把真实密码写进 `config/build.json`、站点文件、构建请求、议题或日志。

### 独立部署 `site/wrt`

`site/wrt` 是完整的静态网站，可以独立托管。请把整个目录（含 `config/`、`data/`、页面、脚本与样式）部署到博客、静态托管或其他静态站点。实际部署必须从包含上述配置与受控输出、且提交号完整的干净检出中执行：

```powershell
node tools/prepare-web-deployment.mjs --commit <40位提交号> --branch <dev 或 main>
```

该命令生成被忽略的 `site/wrt/data/build-meta.json`。部署必须携带与 `site-version.json` 一致的元数据；元数据缺失、非法或陈旧时提交入口保持禁用。网页发布流程的站点准备阶段只执行 `node tools/stamp-site-version.mjs --check` 与 `prepare-web-deployment`，不会在部署现场修改配置。独立托管只改变网页发布位置，不改变构建身份：每个构建请求仍必须对应目标 AutoBuild 仓库的同一提交。Catalog 仍然是来源、分支、目标/机型、软件包、Kconfig、依赖与兼容性事实的唯一来源；仓库配置不能声明或修改高级 Catalog 事实。

## 命名与保留

运行标题：

```text
staging-260810_0857/anonymous#161/Generic_x86/64/lede/master/generic
```

产物名称：

```text
staging-260810_0857-anonymous#161-BUILD-LOGS
```

用户填写的构建标识会被保留，`#161` 是原始构建议题编号。所有可下载的固件、配置、构建日志、可选软件包与其他固件产物统一保留 **60 天**；只有内部中转的原始桥接产物保留一天，并在发布后删除。

## 数据与兼容性

- 一个 Catalog 通道发布指向一个不可变的资产提交。该提交的清单不必携带资产引用；新的产出方把通道来源信息留在资产清单之外。显式冲突的身份仍会被拒绝。历史配置导入继续受支持，但重跑失败的作业会沿用原先固定的请求：请在更新后的站点重新加载配置并生成新请求，才能用上修好的快照。
- 浏览器与 Worker 共用 Catalog 图的选择与校验：优先使用声明为第五版的紧凑图，否则回退到旧版图。解码后的载荷拥有自己的关系结构；可选的索引声明必须与之一致。Worker 重建仍要求完整带类型的关系以及精确的源码、哈希与体积身份。历史配置导入继续受支持。如果请求在产物身份产生之前校验失败，运行只保留诊断日志，不会尝试发布固件。
- 来源/分支菜单与语言最先加载。精选应用、隐藏项、帮助、兼容性与镜像规则按 `site/wrt/config/site.json` 中 `catalog.loading` 的空闲队列随后加载。
- 可选应用来自当前分支真实软件包与 Kconfig 的交集；共享描述不能覆盖可用性。软件包子选项不是插件，也不是探测根节点。官方 OPKG/APK 体积必须与来源、分支、架构和原生软件包版本匹配。只加载当前架构分片，且只统计最终标记为 `y` 的安装体积，不统计下载体积。未知体积的标签会被隐藏，但不会从已选插件列表中移除。根文件系统在 50% 与 80% 处的黄色/红色提示要求完整的安装体积覆盖，而不是部分观测；它们不是构建门禁。
- `compatibility.json` 接受第二至第六版。第四版可以通过 `buildDependency` 把已验证的构建失败绑定到某个构建软件包；新的图决策从精确的 Catalog 图推导触发条件，旧的 `triggerPackages` 只作为可读数据保留，不再驱动新的告警或动作。第四版的关系资产在紧凑编解码往返中保留带类型的默认值、取值范围、可见性、选项、选择与隐含关系、软件包能力以及表达式语法树。`relationsComplete: true` 加上包含 `complete-kconfig-relations-v1` 的 `relationCapabilities` 才证明完整带类型的关系图。独立的 `packageClosureComplete: true` 与包含 `complete-package-build-closure-v1` 的 `packageClosureCapabilities` 只证明软件包构建闭包，绝不能把部分关系图提升为完整。第五版可以在 `evidence` 中保留精确观测，同时让经过显式评审的 `preventive` 策略只在失败软件包确实存在的通配环境中生效。未知或有歧义的图证据视为无法判定，浏览器绝不会猜测告警或动作。
- 构建失败建议使用精确的 Catalog 图：先由反向索引找出候选，再逐个用候选自身的前向依赖、选择/隐含与软件包提供者关系证明。方案只包含最少的用户可控根节点与失败软件包；共享的 Kconfig 意图负责自动清理。三层始终区分：上游 `.config` 使用 `CONFIG_PACKAGE_<名称>`，Catalog/Kconfig 模型使用 `PACKAGE_<名称>`，构建闭包使用上游 `.packageinfo` 与 Makefile 中的真实软件包名。虚拟能力只是提供者名称，绝不生成配置符号或软件包记录，所有者也不会与自身提供的能力冲突。
- 编译前 Worker 会对 `.config` 做哈希，运行 `make prepare-tmpinfo V=s`，并要求前后配置不变、原生 `.packageinfo` 与 `.packagedeps` 非空。无配方的 GNU Make 适配器展开生成的编译边赋值，但不引入根构建 Makefile，也不运行官方配置补全。目标/宿主域、已选/默认变体、自源码过滤与提供者保护都保留上游语义。缺少原生图证据或生效源码身份时视为无法判定。与快照绑定的符号种类凭据区分软件包子选项与具体软件包，刷新后的原生软件包记录优先。
- 强制选择的默认值遵循 Catalog 已验证的原生声明顺序，包括不在当前目标投影内的成员。共享解析器把生效的选择默认值与带类型标量默认值同时写入最终 `.config` 与 JSON 覆盖项，保留显式值，并在其所有者失效时丢弃新推断出的标量默认值。缺少顺序或成员证据时保持延后处理。历史导入继续受支持；这些回归并不保证任意上游配置都能对齐。
- 共享运行时保留原生 Kconfig 边界：布尔默认值 `m` 仍是带类型的源码字面量，注释只在引号外剥离，引号外的 `@` 作为普通语法树周围的忽略字符告警，`@` 之后的符号会保留。完整的生效源码证明且没有未解析的动态预处理，才能区分原生未定义符号与目标投影遗漏；外部符号类型只接受来自真实解析定义且带投影来源的证据。未求值的 `$(shell,...)` 或动态赋值会让关系保持不完整，因此推迟判定。
- 选择的 `reset if` 作为 Catalog 数据保留，但原生 mconf/nconf 只在交互式地把非 Y 成员切换为 Y 时清空全局 `S_DEF_USER` 层。静态导入、序列化、Worker 重建与浏览器交互都不会声称复现这次全局重置；不支持或未解决的交互保持显式的 `unsupported`/`deferred` 结果。
- AutoBuild 不做每周数据同步。新发布的来源/分支数据通过 Catalog 自动可用，无需更新 AutoBuild 源码。

## 测试

### 运行时性能与历史导入

- 新的 Catalog 快照可能声明第五版关系结构的紧凑图。加载器优先使用它，校验不可变资产契约，并在不丢图事实的前提下解码共享定义表与表达式表。旧版图格式与历史配置/JSON 导入继续受支持；声明了却校验失败的资产不会被静默换成另一个快照。
- 提供者索引与依赖索引按模型缓存；兼容性文档在边界处只归一化一次；健康的配置预检不会构造修复方案。构建失败清理也会检查已禁用失败目标的依赖，但这些只是清理候选，不是它们能编译该目标的证据。共享、受保护或未解析的依赖会被保留并解释；不维护静态的软件包族清单。
- 带类型的默认值只在其所属符号的依赖允许时才落地。所有者无效或未知时，绝不能凭空生成正向布尔/三态或标量默认值，从而破坏主题这类无关选择。测试覆盖布尔、三态、字符串、整数与十六进制，以及所有者无效、未知与生效三种情形。
- 导入本身不会打开兼容性弹窗。请用 **测试** 或生成/下载构建 JSON 来执行配置预检与兼容性检查。应用建议、关闭应用结果弹窗后，让同一次检查跑完；未解决的证据保持显式，而不是启用猜测出的修复。
- 直接编辑插件或高级菜单可能显示去抖后的非模态兼容性提示。等价方案在去重时会保留所有已解析的软件包身份，规则偏好的取消项不会丢失。
- 建议会通过共享 Kconfig 运行时处理继承偏好、依赖选项与清理。完全相同的可执行方案只算一条建议；真正不同的备选仍由用户选择。请再次点 **测试** 并导出/重新导入 JSON 验证：恢复的默认值不得复活旧的导入选择，建议也不得引入新的阻断性配置错误。

### 本地检查

```powershell
node tools/test-catalog-engine.mjs
node tools/test-build-closure.mjs
node tools/check-all.mjs
node tools/dev-assistant.mjs prepare
node tools/dev-assistant.mjs verify
```

本地预览：

```powershell
node tools/serve.mjs
```

打开 <http://localhost:8642/>，测试来源/分支切换、目标/机型、精选应用、高级菜单、兼容性提示、自检与请求导出。

## 维护者边界

- Catalog 是 Kconfig、依赖、菜单、符号与类型、来源/分支、精选应用、体积与兼容性证据的权威。
- 不要在 `site/wrt/app.js` 里写规则或插件专属条件，也不要新增构建端冲突锁。
- 共享应用描述请在 Catalog 中更新。官方 OPKG/APK 索引在生成时提供按架构、按版本匹配的观测；旧的聚合体积库与每周体积流程已经退役。
- 网页翻译请编辑 `tools/i18n-source.json` 与 `tools/i18n-translations.json`；`site/wrt/data/i18n/` 是生成的打包结果，不能直接编辑。
- 软件包回归请使用页面内的 **软件包兼容性探测**。它复用高级菜单的 Kconfig 状态，并暴露 Catalog 描述的七个深度：从第一级配置解析到第七级重启验证。第二至第七级默认在同一作业内做基线 B 与最终 A 的对比；显式只测最终状态时会关闭对比。GitHub 在创建矩阵之前会重新校验权限与请求。
- 每一次 AutoBuild 改动都必须运行 `prepare`，它会按上海时区更新 `VERSION` 与 `site-version.json`。
- 克隆后请编辑 `site/wrt/config/site.json` 作为公开站点默认值、编辑 `config/build.json` 作为构建端设置，然后运行 `prepare`。不要把 Catalog 的来源/分支、目标/机型或软件包事实复制进本仓库。

另见 [架构说明](ARCHITECTURE.md) 与 [开发者指南](docs/DEVELOPER.md)。

## 许可

本项目按 [GNU GPLv3 或更高版本](LICENSE) 授权。[中文说明](LICENSE.zh-CN.md) 仅供参考；版权与公开联系地址见 [NOTICE](NOTICE)。

## 致谢

[OpenWrt](https://github.com/openwrt/openwrt) · [ImmortalWrt](https://github.com/immortalwrt/immortalwrt) · [Lean LEDE](https://github.com/coolsnowwolf/lede) · [hanwckf mt798x](https://github.com/immortalwrt/immortalwrt-mt798x) · LuCI 以及所有软件包作者。
