#!/usr/bin/env bash
# experiment/setup.sh — LLM Wiki 对比实验环境（v1 Karpathy skill + v2 agentmemory）
#
# 用法：
#   NOTEBOOK_SOURCE_VAULT=/path/to/your/markdown/vault bash setup.sh
#
# 或者不带参数直接跑，脚本会尝试探测常见 Obsidian vault 路径。
#
# 幂等：重复运行不会重装。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"

# ========== 1. prerequisites ==========
missing=()
for cmd in node npm git curl python3; do
  command -v "$cmd" >/dev/null || missing+=("$cmd")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "⚠️ 缺依赖：${missing[*]}"
  echo "   node/npm/git/curl/python3 都要装（推荐 volta / brew / nix）"
  exit 1
fi
echo "✓ prerequisites OK"

# ========== 2. 探测 / 询问用户的 vault 路径 ==========
VAULT="${NOTEBOOK_SOURCE_VAULT:-}"
if [ -z "$VAULT" ]; then
  # 常见 Obsidian vault 位置探测
  for candidate in \
    "$HOME/Documents/Obsidian Vault" \
    "$HOME/Library/Mobile Documents/iCloud~md~obsidian/Documents/Obsidian Vault" \
    "$HOME/Notes" \
    "$HOME/vault" ; do
    if [ -d "$candidate" ]; then
      VAULT="$candidate"
      break
    fi
  done
fi

if [ -z "$VAULT" ] || [ ! -d "$VAULT" ]; then
  echo ""
  echo "⚠️ 未探测到 markdown vault。"
  echo "   请设置 NOTEBOOK_SOURCE_VAULT 环境变量指向你的目录（含大量 .md 文件），例如："
  echo ""
  echo "     export NOTEBOOK_SOURCE_VAULT=~/my-notes"
  echo "     bash experiment/setup.sh"
  echo ""
  echo "   或者任意 Obsidian vault / Zettelkasten / 文档目录。要求：目录内至少一层 .md 文件。"
  exit 1
fi
echo "✓ source vault: $VAULT"
md_count=$(find "$VAULT" -name "*.md" 2>/dev/null | wc -l | tr -d ' ')
echo "  探测到 $md_count 个 .md 文件"

# ========== 3. symlink raw/ ==========
for D in v1-karpathy v2-agentmemory; do
  mkdir -p "$D"
  if [ ! -e "$D/raw" ]; then
    ln -sf "$VAULT" "$D/raw"
    echo "✓ ln $D/raw → $VAULT"
  else
    echo "· $D/raw 已存在，跳过"
  fi
done

# ========== 4. v1: Karpathy skill（从 Astro-Han repo clone 完整版）==========
#   注意：不用 `npx add-skill`——它只装 SKILL.md 且装到 .agents/skills/，
#   Claude Code 认不到；也拿不到 references/ 模板文件。
#   改用 git clone 到 project-scope 位置 .claude/skills/
PROJ_ROOT="$HERE/.."
SKILL_DIR="$PROJ_ROOT/.claude/skills/karpathy-llm-wiki"
if [ ! -f "$SKILL_DIR/SKILL.md" ]; then
  echo "→ 装 v1 skill (git clone Astro-Han/karpathy-llm-wiki)..."
  mkdir -p "$PROJ_ROOT/.claude/skills"
  git clone --depth 1 https://github.com/Astro-Han/karpathy-llm-wiki.git "$SKILL_DIR"
else
  echo "· v1 skill 已装，跳过 ($SKILL_DIR)"
fi

# ========== 5. v2: agentmemory global install ==========
if ! command -v agentmemory >/dev/null 2>&1; then
  echo "→ 装 v2 agentmemory (npm install -g @agentmemory/agentmemory)..."
  npm install -g @agentmemory/agentmemory
else
  echo "· agentmemory 已装：$(command -v agentmemory)"
fi

# ========== 6. 启动 / verify agentmemory server ==========
if curl -s --max-time 3 http://localhost:3111/agentmemory/health >/dev/null 2>&1; then
  echo "✓ agentmemory server 已在跑（localhost:3111）"
else
  echo "→ 启动 agentmemory server（从 experiment/ 起，Round B 数据会落到 experiment/data/）..."
  cd "$HERE"
  nohup agentmemory > /tmp/agentmemory.log 2>&1 &
  sleep 5
  if curl -s --max-time 3 http://localhost:3111/agentmemory/health >/dev/null 2>&1; then
    echo "✓ agentmemory server 启动成功"
    echo "  日志：/tmp/agentmemory.log"
    echo "  viewer：http://localhost:3113"
  else
    echo "⚠️ agentmemory server 启动失败，看 /tmp/agentmemory.log"
    tail -20 /tmp/agentmemory.log
    exit 1
  fi
fi

# ========== 7. 生成 vault inventory（本地，不 commit）==========
INV="$HERE/vault-inventory.md"
{
  echo "# Vault Inventory（本地生成，gitignored）"
  echo ""
  echo "**vault**: \`$VAULT\`"
  echo "**大小**: $(du -sh "$VAULT" 2>/dev/null | awk '{print $1}')"
  echo "**md 数**: $md_count"
  echo "**生成时间**: $(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  echo ""
  echo "## 各顶层子目录"
  echo ""
  echo "| 目录 | md 数 | 大小 |"
  echo "|---|---|---|"
  for d in "$VAULT"/*/; do
    [ -d "$d" ] || continue
    name=$(basename "$d")
    case "$name" in
      .obsidian|.trash|.git|node_modules|images|assets) continue ;;
    esac
    count=$(find "$d" -name "*.md" 2>/dev/null | wc -l | tr -d ' ')
    size=$(du -sh "$d" 2>/dev/null | awk '{print $1}')
    echo "| $name | $count | $size |"
  done
} > "$INV"
echo "✓ vault inventory: $INV（gitignored，仅本地参考）"

echo ""
echo "════════════════════════════════════════════════════════"
echo " 环境就绪。按 experiment/RUNBOOK.md 开始跑 ingest。"
echo "════════════════════════════════════════════════════════"
