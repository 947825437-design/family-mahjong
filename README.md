# 家庭麻将预约系统（MVP）

手机网页（H5）麻将桌预约系统，专为家庭/朋友约麻将设计，微信内打开体验友好。

## 功能一览

- 📅 **可预约日期由管理员发布**：管理员在后台「发布可预约日期」选择任意日期（自动显示星期几）发布/关闭；未发布的日期不可预约。未发布任何日期时，默认开启今天/明天（首次发布后完全由管理员掌控）
- 🕐 每天两个固定时段（下午 13:00-17:00、晚上 19:30-23:30）
- 🀄 两张麻将桌（A/B），每张 4 个座位（上/右/下/左），点空闲座位即可预约，**一人可约多个座位**
- ✍️ 预约人昵称本地自动记忆 + 手动填写（微信环境友好）
- 🚫 防重复预约：同一天 + 同一时段 + 同一桌 + 同一座位只能被一人预约；每桌最多 4 人（两张桌合计最多 8 人）
- 🙋 我的预约：查看 / 取消自己的预约
- 🔄 首页状态每 15 秒自动刷新，多人实时可见
- 🛠 管理员后台 `/admin.html`：查看、取消、手动添加、历史记录

## 运行方式

要求已安装 Node.js（建议 16+）。

```bash
cd 约麻将
node server.js
```

启动后访问：

- 预约首页： http://localhost:3000/
- 管理员后台： http://localhost:3000/admin.html
- 默认管理员密码： `dyh168168`（可用 `ADMIN_KEY` 环境变量覆盖）

### 自定义

```bash
PORT=8080 ADMIN_KEY=你的密码 node server.js
```

- `PORT`：端口
- `ADMIN_KEY`：管理员密码

### 管理员微信提醒（预约/取消实时通知）

有人预约或取消时，会自动推送消息到你的微信，方便随时掌握动态。基于 **Server酱（ServerChan）** 或 **PushPlus**（均为免费、无需认证服务号）：

1. 去 **Server酱** https://sct.ftqq.com 用微信扫码登录，复制「SendKey」；
   或去 **PushPlus** https://www.pushplus.plus 注册，复制「Token」。
2. 启动服务时带上对应环境变量：

   ```bash
   # 方式一：Server酱
   SERVERCHAN_KEY=你的SendKey node server.js

   # 方式二：PushPlus
   PUSHPLUS_TOKEN=你的Token node server.js
   ```

3. 桌面便携版 `发布版/start.bat` 已预留配置位：取消对应 `set` 行的注释并填入 key 即可。
4. 触发时机：用户创建预约、用户取消预约、管理员代约、管理员取消预约，都会推送。
5. 未配置 key 时系统静默跳过，不影响预约主流程。

> 推送目标是「绑定的那个微信」（你扫码关注的公众号），所以天然只提醒管理员本人。

#### 以后想“换接收人”或“多人同时接收”，怎么做？

**① 把提醒从你换成另一个人（单人）**
- Server酱一个 SendKey = 绑定一个人。让新接收人去 https://sct.ftqq.com 用自己微信扫码登录，复制他自己的 SendKey（SCT 开头）。
- 把运行配置里的 `SERVERCHAN_KEY` 换成他的 key，重启服务即可。
  - 桌面版：编辑 `发布版/start.bat` 里的 `set SERVERCHAN_KEY=...`，双击重启。
  - 部署版（Render）：在 Render 控制台改环境变量 `SERVERCHAN_KEY`，重新部署。
- PushPlus 同理，换 `PUSHPLUS_TOKEN`。

**② 想让好几个人都收到（多人接收）**
- 用 **PushPlus「一对多」**：去 https://www.pushplus.plus 创建一个「一对多群组」，拿到**群组 Token**；
- 要让谁收到，谁就扫码关注这个群组（在 PushPlus 公众号里点“我的订阅”）。
- 把 `PUSHPLUS_TOKEN` 设为这个群组 token，并把 `SERVERCHAN_KEY` 留空（否则 Server酱 那一人也会同时收到）。
- 现在两个渠道已相互独立：都配置就都推，可灵活组合（例如自己 Server酱 收 + 再建 PushPlus 群让家人一起收）。

> 安全提醒：不要把带 key 的 `start.bat` 或代码公开到 GitHub；部署到 Render 时请用 Render 的环境变量配置 key。

## 桌面便携版（双击运行，免安装，当后台用）

如果你只想在自己电脑上当"后台"运行（不用装 Node、不用命令行），直接用项目里的 **`发布版/`** 文件夹：

1. 把整个 `发布版/` 文件夹复制到任意 Windows 电脑（U 盘、另一台电脑都行）。
2. **双击 `发布版/start.bat`**：
   - 自动启动预约服务（后台窗口保持打开 = 服务在跑）
   - 自动用浏览器打开管理后台 `http://localhost:3000/admin.html`
   - 关闭那个黑色窗口 = 停止服务
3. 同一台电脑/同局域网的朋友，浏览器打开 `http://<你电脑的IP>:3000/` 即可预约。
4. 预约数据保存在 `发布版/data.json`，长期留存（除非你手动删除）。

> 该文件夹已自带 `node.exe` 运行时，目标电脑**无需安装任何软件**。
> 若双击被系统拦截，右键 `start.bat` → 属性 → 勾选"解除锁定"后再运行即可。
> 想让朋友在外面（非局域网）也能约，仍需把服务部署到公网（见下）。

## 安装为手机 App（PWA，管理员随时操作）

后台页面已做成 PWA（渐进式 Web 应用），**无需下载安装包**，在手机浏览器里"添加到主屏幕"后就是一个带图标、全屏显示的 App：

1. 在手机浏览器打开：**`http://<运行后台的电脑IP>:3000/admin.html`**（或你部署后的公网地址 `/admin.html`）。
2. 输入管理员密码登录。
3. 按浏览器提示操作：
   - **安卓 Chrome/Edge**：地址栏弹出"添加到主屏幕"，或在菜单 ⋮ → "添加到主屏幕"。
   - **iPhone Safari**：点击底部/顶部 分享按钮 → "添加到主屏幕"。
4. 手机桌面就会出现一个名为 **"麻将管理"** 的 App 图标，点开即可全屏进入后台，随时发布日期、查看预约、取消/代约。

> 因为后台数据跑在你电脑（或公网服务器）上，所以"随时操作"的前提是运行服务的那台设备保持开机且联网。想要彻底 7×24 不关机能用，建议部署到 Render 等云端（见下）。

## 部署到公网（让朋友在微信里点开就能约）

本项目是「带后端」的网站，必须把 Node 服务跑在公网、且为 **HTTPS** 域名，微信才能直接打开。
两种方案，**任选其一**：

### 方案 A：Render 一键部署（推荐，彻底不依赖你电脑）

代码跑在云端服务器，你关机朋友也能约，链接固定（`*.onrender.com`）。

> 本仓库已做好部署准备：`package.json`（`npm start` 零依赖）、`render.yaml`（Render Blueprint，已修掉 `PORT` 覆盖坑，预留 `ADMIN_KEY` / `SERVERCHAN_KEY` 环境变量）、服务已绑定 `0.0.0.0`。

**第一步：把代码推到你的 GitHub（只需做一次）**

本机仓库已 `git init` 并提交。在电脑上打开「Git Bash / 终端」执行（把 `你的用户名` 换成你的 GitHub 用户名）：

```bash
cd 约麻将
# 1) 在 github.com 新建一个空仓库，例如名为 family-mahjong，然后关联：
git remote add origin https://github.com/947825437-design/family-mahjong.git
# 2) 推送（如果默认分支是 master 就改成 master）
git branch -M main
git push -u origin main
```

**第二步：一键部署到 Render**

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/947825437-design/family-mahjong)

点上面按钮（或手动）：打开 https://dashboard.render.com → New → **Blueprint** → 关联刚才的 GitHub 仓库 → Render 会按 `render.yaml` 自动建好服务并部署。

部署完成后，在 Render 控制台 **Environment** 里补两个变量（也可不改，代码已有默认值）：
- `ADMIN_KEY`：管理员密码（默认已是 `dyh168168`）
- `SERVERCHAN_KEY`：Server酱 SendKey（填了微信提醒才生效，不填则无提醒）

得到固定地址：
- 预约首页： `https://family-mahjong-xxx.onrender.com/`
- 管理员后台： `https://family-mahjong-xxx.onrender.com/admin.html`
- 手机装 App：用手机浏览器打开后台地址 → 添加到主屏幕（见上「安装为手机 App」）。

> 免费版注意：15 分钟无访问会自动休眠，首次打开慢几秒（唤醒后正常）；**重新部署代码（push 新代码）时云端 `data.json` 会重置为空**（日常运行/重启间数据正常保留）。如需跨部署永久保留预约数据，可在 Render 挂「持久磁盘 Persistent Disk」或改用数据库——需要的话我帮你加。
> 想要更低延迟（离国内近），可把 `render.yaml` 的 `region: oregon` 改成 `singapore`（免费额度取决于账号，若报错再改回 oregon）。

**Railway（同样免费起步）：**

1. 打开 https://railway.app → New Project → Deploy from GitHub Repo，选本项目。
2. Railway 自动识别 `package.json` 并用 `npm start` 启动；它注入的 `$PORT` 本项目已支持。
3. 部署后得到固定 `https://<项目>.up.railway.app` 地址。

### 方案 B：Cloudflare 命名隧道（固定链接，但仍需你电脑开着）

适合不想注册云平台的用户。它能给你一个**固定不变**的 `*.cfargotunnel.com` 链接（不像快速隧道会变动），但隧道和预约服务都跑在你这台电脑上，**电脑关机链接就失效**。

1. 注册免费 Cloudflare 账号： https://dash.cloudflare.com/sign-up
2. 在本机命令行执行（已下载好 `cloudflared.exe`）：
   ```bash
   # 1) 登录（会打开浏览器授权，用刚才注册的账号）
   ./cloudflared.exe login

   # 2) 创建命名隧道（记住输出的隧道 ID / 名称）
   ./cloudflared.exe tunnel create mahjong

   # 3) 运行隧道，指向本地预约服务
   ./cloudflared.exe tunnel run --url http://localhost:3000 mahjong
   ```
3. 运行后控制台会给出固定地址，形如 `https://mahjong-xxxx.cfargotunnel.com`，
   预约首页 `https://mahjong-xxxx.cfargotunnel.com/`、后台 `.../admin.html`。
4. 想开机自启，可把第 3 步做成计划任务 / 写进启动脚本。

### 关于「微信昵称自动获取」

当前 MVP 用「本地记住昵称 + 手动填写」达到等效体验。若要做到**真正读取微信昵称**，需接入微信网页授权（OAuth2，必须有认证的服务号 AppId/AppSecret），在 `server.js` 的 `/api/book` 处替换昵称来源即可——部署到公网后这一步才有意义。需要我接可以再说。

### 目录结构

```
约麻将/
├── server.js          # 零依赖后端（API + 静态服务）
├── package.json       # 云部署入口（npm start）
├── render.yaml        # Render 一键部署蓝图
├── data.json          # 预约数据（运行时自动生成）
├── PRD.md             # 产品需求文档
├── README.md          # 本文件
└── public/
    ├── index.html     # 手机预约首页
    └── admin.html     # 管理员后台
```

### 接口说明（简要）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET  | /api/status | 今天/明天日期、时段、桌子、当前有效预约 |
| POST | /api/book | 创建预约（含唯一性校验） |
| POST | /api/cancel | 取消预约（本人或管理员） |
| GET  | /api/my?userId= | 我的预约 |
| GET  | /api/admin/bookings?key= | 管理员查看全部 |
| POST | /api/admin/add \| delete \| update | 管理操作 |

