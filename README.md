<img src="www/logo.svg" width="88" alt="Anima List 标志" align="right">

# Anima List

一个给动漫爱好者自用的追番与补番记录工具。把想看的作品、观看进度、单集感想和评分放在一起，在电脑和手机之间延续自己的观看记录。

无需登录即可在本机使用；需要跨端同步时，再注册云同步账号。

**v1.4.0** 新增 B 站追番导入、今日计划、观看热力图和独立手动存档。还可以把喜欢的番剧封面设为开屏，离线打开也能看到。

[下载已发布的 v1.4.0](https://github.com/KAGUYA284/anima-list/releases/tag/v1.4.0) · [完整使用说明](docs/软件使用说明.md) · [项目结构](#项目结构) · [更新记录](docs/工作内容说明.md)

## 可以做什么

- **管理追番与补番**：按年份、季度整理作品，支持想看、在看、搁置、已看完和放弃，并根据观看状态自动调整季度归类。
- **记录每一集**：主页点击 `+1` 更新进度；详情页按集保存感想、星级和观看时间，支持折叠与跳到当前集。
- **浏览季度新番表**：按年份、季度及周一至周日浏览作品，直接加入待看，添加后留在原来的位置。
- **安排更新次序**：按固定星期或最近更新排序，可选择当天、昨天为起点；启动时可显示当日和昨日更新。
- **查看番剧资料**：自动补充封面、简介、制作人员、角色和声优；保存过的资料与缩略图可离线查看。
- **备份与跨端同步**：JSON 导入导出、重要操作与日常同步各 3 份备份、删除后 3 秒撤销，以及手机与电脑之间的云同步。

![补看上季度作品，在主页记录 3/13 集进度](docs/images/readme-list.png)

## 下载与启动

从 [v1.4.0 Release](https://github.com/KAGUYA284/anima-list/releases/tag/v1.4.0) 下载。升级前请导出 JSON 备份，多端同步用户请一并升级各设备。

| 版本 | 使用方法 |
| --- | --- |
| Windows 安装版 | 下载 `Anima-List-Setup-1.4.0.exe`，安装后从桌面或开始菜单打开 |
| Windows 免安装版 | 下载名称带 `Windows-Portable` 的 ZIP，完整解压后运行 `Anima List.exe` |
| Android | 下载并安装 `Anima-List-v1.4.0-signed.apk` |
| 网页版 | 下载名称带 `Web` 的 ZIP，完整解压后双击“启动网页版.cmd”，使用期间保留服务窗口；不需要安装 Node.js |

Windows 免安装版日常重启会保留记录，数据目录是程序旁的 `portable-user-data`。项目发布脚本重新部署该目录时会清空这些数据；更新前请导出 JSON，并将下载包解压到新文件夹。下载包不携带个人记录、登录状态或运行缓存；缓存测试版仅用于本地开发，不上传到 Release。

## 自定义开屏

在 **设置 → 外观 → 自定义开屏** 中，点“选择番剧”搜索番剧库，或点“上传图片”选择本地 JPG、PNG、WebP（最大 15 MB）。预览后点击“保存开屏”，下次启动生效。自定义图片只保存在本机。想换回下图时，点“恢复默认”再保存。

<p align="center">
  <img src="www/start-pc.jpeg" alt="Windows 默认横版开屏" width="72%">
  <img src="www/start-android.jpeg" alt="Android 默认竖版开屏" width="22%">
</p>

## 快速上手

- **迁移 B 站追番**：设置 → 数据管理 → 选择导入 → 从哔哩哔哩导入，输入数字、`UID：数字` 或空间链接。勾选作品后优先按媒体编号匹配，再用日文原名、中文名和别名搜索。未命中时可以修改关键词，按首播日和集数核对后手动选择或跳过。已有记录自动跳过。
- **需要帮助或找回记录**：设置中的 ⓘ 可展开对应说明。在“数据管理”展开“自动备份”即可选择备份恢复。
- **随机选番**：在“今日”点击“随机抽一部”，默认从已播待看中抽选，也能切换二刷、补番、追番和想看；点结果看详情，点“换一部”重抽。
- **浏览和整理详情**：点声优或动画制作公司查看参与作品与 Bangumi 资料。在设置 → 番剧信息 → 详情页展示顺序，用上下箭头调整模块。

下面以 2026 年夏季番《相反的你与我 第二季》为例。Bangumi 对应条目名为 **《相反的你和我 第二季》**，日文名为 `正反対な君と僕 第2期`，首播日期为 2026-07-05。演示截图来自独立本地副本，不包含个人观看记录。

### 1. 添加一部作品

1. 点击主页右上角“添加”，搜索“相反的你和我”或日文标题。
2. 选择带有“第二季／第2期”的条目，核对首播日期和集数。
3. 跟随播出进度观看时选“追番”；像本例这样补看上季度作品时选“补番”，填写开始观看日期。
4. 点击“保存”。如果暂时不看，已看集数保持 0，作品会归入“想看”。

![搜索并选择第二季条目](docs/images/readme-add.png)

也可以点击主页设置右侧的日历图标打开新番表，选择“2026 年／夏季”，找到作品后点击“加入待看”。软件会先匹配 Bangumi 条目，再补充资料并检查是否已经添加。

### 2. 更新进度，记录单集感想

在主页点击作品卡片上的 `+1`，即可记录又看完一集。点击卡片进入详情，可以用 `−`、`+` 调整进度，也可以点击右上角扳手编辑资料。

本例先保存为已看 2 集，再在主页点击一次 `+1`，进度变为 **3/13**。因为在秋季开始补看夏季作品，当前记录显示在秋季列表中。

在“集数记录”中，为已经看过的集数填写感想、点亮星级，并按需要修改观看时间。内容会自动保存；记录较多时，可以收起整个区域，或用“跳到当前集”直接定位。

![第三集感想、五星评分与自动记录的观看时间](docs/images/readme-episode-notes.png)

主页左滑卡片（电脑端用鼠标向左拖动）可以展开齿轮编辑和删除按钮。删除后提示条保留 3 秒撤销入口，点“×”可以提前关闭。

### 3. 按自己的习惯整理

- **封面或文字列表**：设置 → 列表显示。
- **更新排序**：设置 → 番剧信息 → 展示次序；可从当天或昨天起，优先显示最近更新的作品。
- **启动提醒**：设置 → 启动提醒；当日和昨日可以同时开启。
- **资料不完整**：在设置 → 数据管理使用“一键获取所有番剧信息”跳过已有资料的作品，或用“更新番剧信息”重查全库或仅更新最新一个季度。旧版总集数包含特别节目时，可用“更新全部”按正片话数校正。两个任务均可在切页后继续。
- **查看使用说明**：设置页最下方。首次使用且没有番剧时会自动打开，目录默认折叠。

追番在看时随预计播出进度跨季移动，已看完后回到首播季度；补番在看时显示在当前季度，完成后按看完日期归档。想看、搁置和放弃按首播季度归档。

### 4. 备份或换设备

在“设置 → 数据管理”导出 JSON，可在另一台设备导入。JSON 和 B 站导入都需要联网，未匹配到 Bangumi 动画或未读到详情的作品会跳过。JSON 导入时可选“仅添加新番”“保留本地”或“使用导入记录”；默认保留本地进度与感想，只补充空缺资料。

需要云同步时，在“设置 → 云同步”用邮箱注册并登录，密码为 8～128 个字符：

1. 首次上传非空本地记录，使用“初始化云端”。
2. 新设备登录同一账号后，使用“恢复自动同步记录”。
3. 日常修改会尝试自动同步。出现冲突时，查看云端上次同步时间，再选择使用哪份记录。
4. 需要保留当前进度时点击“手动存档”。本机按账号保留最近 3 份，云端另存最新 1 份。用“恢复手动存档”读取云端存档。

普通同步保留空数据保护。导入、清空和云端覆盖等操作前会自动备份，可在设置中恢复最近 3 份非空记录。更多操作见[完整使用说明](docs/软件使用说明.md)。

---

## 项目结构

以下内容面向开发者。项目使用 **Vanilla JavaScript + ES Modules + Vite**，共享前端位于 `www/`，通过 Electron 提供 Windows 应用，通过 Capacitor 提供 Android 应用，同时保留独立网页版。

```text
anima-list/
├─ www/                         共享前端源码
│  ├─ index.html                页面入口和启动兜底
│  ├─ logo.svg / start-*.jpeg   矢量图标源和两种默认开屏
│  ├─ css/styles.css            浅色/深色、响应式布局与组件样式
│  └─ js/
│     ├─ app.js                 启动、提醒、缓存队列与平台返回行为
│     ├─ splash.js              开屏选择、预览和本机图片存储
│     ├─ renderer/              列表、详情、表单、设置、新番表模板
│     ├─ events/                对应页面的交互与事件绑定
│     ├─ store.js               应用状态、增删改和设置
│     ├─ data.js / storage.js   数据规范化、导入导出与本地持久化
│     ├─ grouping.js            追番/补番的动态季度归类
│     ├─ list-order.js          列表展示次序
│     ├─ api.js / yuc.js        数据请求、缓存、季度页解析与作品映射
│     ├─ seasonal-import.js     新番表添加与去重
│     ├─ import-enrichment.js   导入前的条目匹配、资料补充与去重
│     ├─ metadata-refresh.js    已加入作品的资料刷新
│     ├─ library-cache.js       长期资料与 IndexedDB 缩略图缓存
│     ├─ backups.js             操作前备份
│     ├─ sync-*.js              云同步请求、决策与本地同步状态
│     ├─ secure-storage.js      各平台凭据存储适配
│     └─ user-guide*.js         内置说明弹窗与 Markdown 渲染
├─ electron/                    Windows 外壳、数据目录和受限 IPC
├─ android/                     Capacitor Android 原生工程
├─ cloudflare/                  Hono + D1 云同步服务、迁移与测试
├─ scf_bangumi_proxy.js          腾讯云 Bangumi/图片代理和 yuc 解析
├─ scripts/                     版本同步、检查、构建与发布整理
├─ tests/                       node:test 测试
├─ docs/                        使用说明、工作记录、架构文档与截图
└─ .github/workflows/ci.yml      GitHub Actions 检查
```

`renderer.js` 和 `events.js` 保留为兼容导出入口，具体逻辑分别放在对应子目录。仓库目前提供 Windows、Android 和 Web 产物；iOS 仅保留 Capacitor 依赖与相关命令，尚无原生工程或发布包。

### 页面与数据流

```text
页面交互（events） → 状态修改（store） → 规范化与本地保存（data / storage）
                          ↓
                    页面渲染（renderer）
```

观看记录和备份使用 IndexedDB，旧版记录首次启动时迁移，设置与短期写入日志使用 localStorage；封面缩略图二进制使用 IndexedDB。网络请求负责补充资料，不阻塞已保存记录的离线使用。JSON 导出保留资料文本和封面地址，云同步主要保存观看记录，两者都不携带图片二进制。

### 番剧数据来源

| 来源 | 主要用途 |
| --- | --- |
| [哔哩哔哩](https://www.bilibili.com/) | 用户主动导入公开的追番和动画影视记录 |
| [Bangumi](https://bgm.tv/) | 规范标题、条目 ID、集数、封面、简介、角色与声优 |
| [yuc.wiki](https://yuc.wiki/) | 季度新番表、播出日期、每周更新时间与时段、制作人员信息 |

新番表使用 [bangumi-data](https://github.com/bangumi-data/bangumi-data)（CC BY 4.0）辅助映射 Bangumi ID 和别名，未匹配时优先使用 yuc 日文标题搜索 Bangumi，中文标题兜底，以 Bangumi ID 和作品关联信息去重。yuc 季度页从 `201910` 起支持，早于 2019 年秋季显示“无数据”。

Bangumi API 和封面优先直连，仅在直连超时后尝试代理。yuc 在 Electron 中由主进程读取固定季度页；Web/移动端先尝试直连，失败时使用腾讯云代理。当前 Electron/SCF 抓取实现使用固定 `yuc.wiki` 主机的 HTTP 页面，客户端与云代理之间使用 HTTPS。

哔哩哔哩导入参考 [AniLog](https://github.com/damageee/AniLog) 的 UID 分页和动画筛选方式。入口在 `www/js/events/bilibili.js`，解析及去重在 `www/js/bilibili.js`。`www/js/bili-match.js` 先从 bangumi-data 的季度数据按 `media_id` 查唯一映射，未命中时读取 B 站媒体页的 `mediaInfo.origin_name`，通过 [OpenCC](https://github.com/nk2028/opencc-js) 辅助简繁转换。`www/js/events/bili-review.js` 处理手动匹配。Electron 和 Android 通过本机网络接口读取，Web 需使用随包的本地服务或 Vite；纯静态托管时可粘贴追番 JSON。

### 云同步与本地数据

`cloudflare/` 使用 Cloudflare Workers、Hono 和 D1，提供注册、登录和按服务端 `revision` 检测冲突的快照同步。客户端共享 `sync-service.js`，不使用设备时钟决定覆盖方向。

Electron 通过系统加密凭据存储保存 Token，Android 使用 Keystore，Web 使用 localStorage。后端部署、D1 迁移、Origin 白名单和 JWT 密钥配置见 [Cloudflare 部署说明](cloudflare/README.md)。

## 本地开发

安装 Node.js 20 或更新版本，然后执行：

```bash
npm ci
npm run dev
```

Vite 默认地址为 `http://localhost:5173`。

| 命令 | 用途 |
| --- | --- |
| `npm run check` | 源码检查、自动化测试、Web 构建和构建产物检查 |
| `npm run build` | 将共享前端构建到 `dist/` |
| `npm run desktop` | 构建并启动 Electron |
| `npm run icons` | 从 `www/logo.svg` 生成 Windows、网页及 Android 多尺寸图标 |
| `npm run desktop:preview` | 生成 Windows 免安装目录 `Anima List/` |
| `npm run desktop:installer` | 生成 Windows NSIS 安装程序 |
| `npm run sync` | 构建前端并同步到 Capacitor 原生工程 |
| `npm run android:release` | 构建已签名 Android Release APK |
| `npm run release:package` | 将已有构建产物整理到统一发布目录 |
| `npm run release:all` | 检查、构建并整理 Windows / Android / Web 产物 |
| `npm run cloud:install` | 安装云同步服务依赖 |
| `npm run cloud:check` | 云同步服务 TypeScript 检查与测试 |

Android 构建需要 JDK 17、Android SDK 35，以及本机签名配置。签名格式参考 [android/keystore.properties.example](android/keystore.properties.example)。

## 版本与发布

`package.json` 的 `version` 是构建版本，`displayVersion` 为可选显示版本。`npm run sync:version` 会同步 `APP_VERSION` 和 Android `versionName`，构建前也会自动执行；Android `versionCode` 需要手动递增。Electron/SCF 请求标识及云服务包版本在发版时同步维护。

构建产物与源码分开：

```text
dist/                          Web 构建结果
Anima List/                    Windows 免安装构建结果
.desktop-build/                Windows 安装程序与中间产物
发布版本/v1.4.0/
├─ Windows/安装版/              NSIS 安装程序
├─ Windows/免安装版/            完整程序目录
├─ Windows/缓存测试版/          独立保存测试数据的完整程序目录
├─ Android/                     已签名 APK
└─ Web/                         启动脚本、本地服务与静态资源
```

修改共享功能后，同步更新 Windows、Android 和 Web 产物。仅修改 README 或截图时不需要重新打包客户端。

生产 `wrangler.toml`、JWT 密钥、Android 签名文件与密码配置、`local.properties`、运行数据和构建目录均不提交到 Git。部署配置使用仓库中的示例文件；Release 仅上传 Windows 安装版、正式免安装版、Android 和 Web，不上传缓存测试版，并排除 `portable-user-data`、`test-user-data` 及其他运行缓存。

腾讯云代理代码有变更时需要单独重新部署，入口为 `scf_bangumi_proxy.main_handler`；部署为 `index.js` 时使用 `index.main_handler`。

更多背景资料：[软件使用说明](docs/软件使用说明.md) · [累计工作内容](docs/工作内容说明.md) · [架构分析](docs/architecture/项目解读分析与改进建议.md)
