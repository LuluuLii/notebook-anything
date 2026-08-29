# notebook-anything · 部署与同步策略

> 这是项目的部署 / 存储 / 同步约定。回答**code 和 data 放在哪、怎么同步、为什么这么分**。
>
> **TL;DR**：code 进 git，data 默认进 iCloud；但 `data/memory/` 和 `data/works/` 这类
> 体积小 + diff 有意义的子目录可以**单独建 git 仓**（见 § 6 混合策略）。

---

## 1. 默认双仓策略：code 走 git，data 走 iCloud

```
~/Developer/github.com/LuluuLii/notebook-anything/    ← 项目根（git 仓）
├ docs/                  ← code: 设计文档
├ agent/                 ← code: notebook agent（runner / orchestrator / specs / tools / hooks）
├ viewer/                ← code: viewer build / runtime
├ importers/             ← code: L0.conv 导入器
└ data → ~/Library/Mobile Documents/com~apple~CloudDocs/notebook-anything/data
                         ↑ 软链接到 iCloud
```

### 为什么这么分

| 维度 | code (git) | data (iCloud) |
|---|---|---|
| 体积 | 小（~MB） | 大（GB 量级，conv 历史） |
| 变更频率 | 偶尔 commit | 每次对话都在变 |
| 适合版本管理 | 适合（diff 有意义） | 不适合（diff 噪声大） |
| 分享性 | 可开源 | 强隐私 |
| 多设备需求 | git pull | iCloud 自动同步 |
| 历史粒度 | 永久（commit history） | 短（iCloud 30 天文件历史） |

### `data/` 内部仍可按需归档

iCloud 没有 git 的完整 history，但有：

- 30 天文件版本历史（iCloud 默认）
- macOS Time Machine 备份（如启用）
- 手动每月 `tar -czf` 一次到外置存储

对我们用户场景够了。**重要的语义记录（用户纠错决策、graduate 时间）都在 `data/memory/LOG.md`，永远不丢**。

---

## 2. 初始化步骤

新机器从 git clone 之后：

```bash
# 1. clone 代码仓
git clone <repo>
cd notebook-anything

# 2. 在 iCloud Drive 建数据目录
mkdir -p "$HOME/Library/Mobile Documents/com~apple~CloudDocs/notebook-anything/data"

# 3. 软链接进项目
ln -s "$HOME/Library/Mobile Documents/com~apple~CloudDocs/notebook-anything/data" data

# 4. 等 iCloud 同步完（新机器初次会拉远端数据）
brctl download "$HOME/Library/Mobile Documents/com~apple~CloudDocs/notebook-anything/" || true
```

**软链接的好处**：项目代码里所有路径都用相对路径 `data/xxx`，无感切换。

---

## 3. data/ 内部布局回顾（v20260810 · IA rev v20260825）

```
notebook-anything/
├ AGENTS.md                        # 记忆包编译产物（agent 载入，在项目根）
├ data/                            # 全部 iCloud 同步，不进 git
│   ├ conversations/               # L0.conv（importer 写）
│   ├ library/                     # L0.lib（用户放）
│   ├ raw/                         # 原始 export，可删
│   ├ memory/                      # L1a
│   │   ├ facts/                   # agent 抽取的可验证断言
│   │   ├ intents/                 # 用户问题（pending/resolved）
│   │   ├ insights/                # 跨 fact 派生 / 统计
│   │   ├ rules/                   # 人 promoted 的规则（agent 只能 propose）
│   │   ├ skills/                  # agent 执行 trace 沉淀（人审后可入 AGENTS.md）
│   │   ├ INDEX.md
│   │   └ LOG.md
│   ├ cache/                       # 派生数据，可重建
│   │   ├ narratives/              # narrative HTML 缓存
│   │   ├ lint/
│   │   └ tool-log.jsonl
│   ├ annotations/                 # 用户在 narrative 上的批注
│   └ works/
│       └ blog/                    # 人手写（agent 不能 write）
```

**变化 vs v0**：
- `memory/semantic/episodic/preference/gap/procedural` → **`facts/intents/insights/rules/skills`**（新五分类）
- `workbooks/` 移除（编辑动作直接在 narrative 上批注 → annotations/）
- 新增 `annotations/`
- `works/skill/` 移到 `memory/skills/`（skill 是 agent 沉淀不是人的作品）
- `AGENTS.md` 出现在项目根（agent 载入位置）

---

## 4. viewer 部署

### 4.1 viewer 形态调整

v0 是 **build-time 预渲染**（每个 conv 一份静态 HTML 文件存在 `data/viewer/conversations/`）。

**v1 转换为运行时渲染**：

- `viewer/` 下放 SPA / SSG 框架（极简 vanilla JS 或轻量 framework）
- 入口 `data/viewer/index.html`（builder 生成一次）
- 它读 `data/conversations/**/*.json`、`data/memory/**/*.md`、`data/probes/...` 按需渲染
- **不再预生成 `data/viewer/conversations/*.html`**

### 4.2 为什么改

| v0 预渲染 | v1 运行时渲染 |
|---|---|
| 一份 conv = 一份 HTML 文件 | 一份 conv = 一份 JSON，HTML 运行时生成 |
| ~400 静态文件 + 几十 MB | 1 个 entry + 小 JS bundle |
| conv 更新要 rebuild | conv 更新刷新就能看 |
| 和 JSON 数据重复 | 单一真源 |
| 手机端打开 file:// 直接看 | 手机端 iCloud Drive 打开 file:// 也能跑 JS |

### 4.3 L1b 仍是缓存 HTML 文件

注意：L1b 视图**仍然写成 HTML 文件**（缓存在 `data/cache/views/`），因为：

- 每个 L1b 是 agent 生成的 self-contained artifact
- 单独打开、单独分享、单独截图都方便
- 不需要 JS framework 来渲染（它本身就是完整 HTML）

所以 viewer 的工作是 **navigate（提供入口、查询、列表）** + **render 单 conv（运行时）**；L1b 由 agent 生成、viewer 只是 host 链接。

---

## 5. iCloud 同步的几个坑（提前防范）

| 坑 | 应对 |
|---|---|
| 同一文件多设备同时改 → conflict | 避免在多设备同时跑 agent；agent 写 memory 前先 `brctl monitor` 看是否有未同步 |
| iCloud 大量小文件同步慢 | `data/cache/` 全 iCloud ignore（用 `.nosync` 后缀或专门排除） |
| 软链接被同步软件破坏 | 软链接放在项目里，**iCloud 端是真目录**；不会双向同步链接 |
| 手机端 iOS Files app 打开 HTML | 部分 iOS 版本 file:// 限制 JS；测试时可用 Working Copy / a-Shell 临时跑本地 server |

### 5.1 `data/cache/` 排除 iCloud 同步

cache 是派生数据，跨设备不一致没关系，反而每台机各跑各的更快：

```bash
# 让 iCloud 跳过 cache（macOS 约定）
touch "$HOME/Library/Mobile Documents/com~apple~CloudDocs/notebook-anything/data/cache/.nosync"
mv data/cache "data/cache.nosync"
ln -s "data/cache.nosync" "data/cache"
```

（或者更简单：cache 放本地 `~/.cache/notebook-anything/`，软链接进来）

---

## 6. 混合策略：data 的部分子目录走 git（推荐）

iCloud 默认覆盖所有 data/，但**有些子目录本质上更适合 git 管理**，用户可以按需挑出来单独建仓。

### 6.1 各子目录的天然归宿

| 子目录 | 默认 iCloud | 适合单独 git？ | 理由 |
|---|---|---|---|
| `data/conversations/` | ✓ | ✗ | 几 GB、高频变、噪声重 |
| `data/library/` | ✓ | ⚠️ | 文件大；URL list 可以 git，文件不行 |
| `data/raw/` | ✓ | ✗ | export 包，可重下载 |
| `data/memory/` | ✓ | ✅ | markdown + frontmatter，体积小，diff 有意义；想看认知演进历史很合适 |
| `data/cache/` | 排除同步 | ✗ | 派生数据，每机各自再生 |
| `data/workbooks/` | ✓ | ⚠️ | 草稿 markdown；隐私感强、想要 history 可以 git |
| `data/works/` | ✓ | ✅✅ | **最适合 git** —— 是分享性强的作品，blog 可直接 GitHub Pages，skill 可发到 awesome-list |

### 6.2 怎么实现"data 子目录单独 git"

主项目的 `.gitignore` 已经 ignore 整个 `data/`，所以子目录单独建仓不会污染主仓。两种典型组合：

**组合 A：纯 iCloud（默认 / 单用户简单场景）**

```
~/.../iCloud/notebook-anything/data/   # 全部 iCloud 同步
└─ data → 项目内软链
```

**组合 B：works / memory 走 git，其余 iCloud（推荐）**

```
~/.../iCloud/notebook-anything/data/
├ conversations/ library/ raw/ cache/ workbooks/   ← iCloud 同步
├ memory/                                          ← git 私有仓（独立）
│   └ .git/                                        ← 自己的 git history
└ works/                                           ← git 公开仓（独立）
    └ .git/                                        ← 可以 push 到 GitHub Pages
```

操作步骤：

```bash
cd data/works
git init
git remote add origin git@github.com:<you>/my-notebook-works.git
echo ".DS_Store" > .gitignore
git add .
git commit -m "initial"
git push -u origin main

# memory 同理
cd ../memory
git init
git remote add origin git@github.com:<you>/my-notebook-memory.git  # private
```

### 6.3 注意事项

- **iCloud + git 同一目录会冲突**：iCloud 看到 `.git/` 也会同步，可能造成 lock file 竞争。**两种缓解**：
  - (a) 把要 git 的子目录**移出** iCloud 路径，在 iCloud 路径下软链回去
  - (b) 在 iCloud 目录里 `touch .git/.nosync`（macOS 约定），让 iCloud 跳过 `.git/`
- **OKF bundle 导出**：`data/works/<kind>/<slug>.md` 设 `shareable: true` 时（见 [memory-schema.md § 9](./memory-schema.md)），build 步可同时输出 OKF bundle 目录，便于第三方工具读取。git 仓里直接 commit OKF bundle 即可分享给生态。
- **`data/memory/LOG.md` 是审计的关键**，走 git 后这一份永远有完整 commit history，比 iCloud 的 30 天文件历史更可靠

### 6.4 决策建议

| 用户场景 | 推荐 |
|---|---|
| 还没想清楚 / 先用起来 | **组合 A**（全 iCloud） |
| 想 publish blog | 至少 `data/works/blog/` 单独 git，推 GitHub Pages |
| 想做"个人知识库可视化演进" | `data/memory/` 单独 git（私有），未来可分析 commit history 看认知漂移 |
| 多设备 + 多人协作 | code git + data 各子目录按 sensitivity 拆 git/iCloud/SyncThing |

---

## 7. 未来：多人协作（暂不做）

- iCloud 是单 Apple ID 内的同步
- 多人协作需要：git private repo for code + 每个 data 子目录决定 git/S3/Dropbox/SyncThing
- 这是 v2+ 议题，v1 单用户单 Apple ID + 选择性 git 完全够

---

## 8. 决策记录

| 决策 | 日期 | 原因 |
|---|---|---|
| code-data 分开 | 2026-06-28 | git 不适合管会话历史这种大且高频变更的私有数据 |
| data 走 iCloud（默认） | 2026-06-28 | macOS 原生、自动同步 Apple 设备、有版本历史 |
| 但 `data/{memory,works}/` 可选择性走 git | 2026-06-29 | 这两类是体积小 + diff 有意义的，适合 commit history；works 还能直接 GitHub Pages |
| viewer/conversations 不预渲染 | 2026-06-28 | 和 JSON 重复；运行时渲染更轻 |
| L1b 仍是 HTML 文件（不变） | 2026-06-28 | 单页 artifact 形态便于分享、截图、摘取 |
