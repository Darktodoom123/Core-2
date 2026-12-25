> This file extends [common-hooks.md](./common-hooks.md) with web-specific hook recommendations.

# Web Hooks

Core-2 uses **npm workspaces** (`apps/operations` as `@core-2/operations`, `packages/field-mobile` as `@core-2/field-mobile`); run commands from the repository root. The JSON below is Claude Code's `settings.json` hook shape as an example — other hosts (Antigravity, Codex) configure the same commands in their own way. PHP formatting hooks are in [php-hooks.md](./php-hooks.md).

## Recommended Post-Edit Hooks

Prefer project-local tooling (`npx` resolves the repo's installed binaries). Do not wire hooks to remote one-off package execution.

### Format on Save

Prettier with the repo config (including `prettier-plugin-tailwindcss`):

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit",
        "command": "npx prettier --write \"$FILE_PATH\"",
        "description": "Format edited frontend files"
      }
    ]
  }
}
```

Whole-tree equivalents: `npm run format` / `npm run format:check`.

### Lint Check

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit",
        "command": "npx eslint --fix \"$FILE_PATH\"",
        "description": "Run ESLint on edited frontend files"
      }
    ]
  }
}
```

Whole-tree equivalents: `npm run lint` / `npm run lint:check`.

### Type Check

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit",
        "command": "npm run types:check",
        "description": "Type-check after frontend edits"
      }
    ]
  }
}
```

For `packages/field-mobile/` use `npm run types:check:mobile`.

There is no CSS linter (such as Stylelint) in the repo; Tailwind class order is handled by `prettier-plugin-tailwindcss`.

## Pre-Write Hooks

### Guard File Size

Block oversized writes from tool input content, not from a file that may not exist yet:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Write",
        "command": "node -e \"let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const i=JSON.parse(d);const c=i.tool_input?.content||'';const lines=c.split('\\n').length;if(lines>800){console.error('[Hook] BLOCKED: File exceeds 800 lines ('+lines+' lines)');console.error('[Hook] Split into smaller modules');process.exit(2)}console.log(d)})\"",
        "description": "Block writes that exceed 800 lines"
      }
    ]
  }
}
```

## Session-End Hooks

### Final Build Verification (optional)

The production build is slow; prefer running it once before reporting web work done rather than on every session end.

```json
{
  "hooks": {
    "Stop": [
      {
        "command": "npm run build",
        "description": "Verify the production build at session end"
      }
    ]
  }
}
```

## Ordering

Recommended order:
1. format
2. lint
3. type check
4. build verification
