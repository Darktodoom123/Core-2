---
name: react-native-review
description: Review React Native / Expo changes in packages/field-mobile for JS-thread and list performance, offline-outbox and secure-storage safety, Android layout (safe area, keyboard) and native configuration. Use for any field-mobile diff or PR; for web or PHP changes use code-review.
---

# React Native Code Review

Review `packages/field-mobile/` changes (React Native 0.86, Expo 57, Expo SQLite offline outbox, Android-first per `Docs/design/mobile.md`). Report findings only; do not refactor or rewrite code during the review.

## Workflow

1. **Gather context.** Run `git diff HEAD` and `git ls-files --others --exclude-standard` for new files (or `gh pr diff <n>`). If there are no changes, check `git log --oneline -5`. Pick out changed JS/TS/TSX, `app.json`/`app.config.*`, `package.json`, and native config.
2. **Inspect the project.** Check `packages/field-mobile/package.json` for React Native, Expo and navigation versions, and whether config or native modules changed (New Architecture: TurboModules, Fabric).
3. **Security pre-scan.**
   - Tokens, passwords and keys never go in plain `AsyncStorage` or unencrypted SQLite; use `expo-secure-store`.
   - No hardcoded API keys or secrets in code; use the app's env/config setup.
   - Deep links: validate URLs and scheme routing.
   - Production API traffic is HTTPS only.
   - A CRITICAL security finding stops the review: report it and continue with the `security-review` skill.
4. **Read each changed file in full** and apply the checklist below.
5. **Report** with the output format below. Only report issues with confidence above 80%.

## Prerequisites

- `npm run types:check:mobile` passes (or its failures are part of the report).
- No merge conflicts, so the diff shows only intentional changes.

## Review Checklist

### Performance and threading (CRITICAL)

- **JS thread blocking**: heavy calculations, large JSON parsing or array work on the JS thread; split it into chunks, defer it with `requestIdleCallback`, or move it off the JS thread (`InteractionManager` is deprecated in React Native 0.86).
- **Chatty native calls**: frequent or large payloads between JS and native modules (scroll events, high-frequency updates).
- **Animations on the JS thread**: `Animated` without `useNativeDriver: true` for non-layout properties; for gesture-driven motion follow `animate-expo` and do not add an animation library the change does not need.
- **Images**: large uncompressed images or no resizing/caching in list views.

```tsx
// BAD - runs on the JS thread
Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: false }).start();
// GOOD - runs on the native UI thread
Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: true }).start();
```

### Rendering and lists (HIGH)

- Inline arrow functions or objects passed as props to `FlatList` `renderItem` or large trees; use `useCallback` / `useMemo` or a memoized item component.
- Missing `keyExtractor`, array index as key, or missing `getItemLayout` for fixed-height rows.
- Repeated state updates inside loops instead of one batched update.

```tsx
// BAD - new renderItem on every parent render
<FlatList data={data} renderItem={({ item }) => <ListItem item={item} onPress={() => handlePress(item.id)} />} />
// GOOD - stable callback
const renderItem = useCallback(({ item }) => <ListItem item={item} onPress={handlePress} />, [handlePress]);
```

### Offline and data integrity (HIGH)

- Mutations go through the SQLite outbox with a stable command ID so retries stay idempotent (root `AGENTS.md` Idempotency).
- No lost writes on app kill or reconnect; errors surface to the user instead of being swallowed.

### Layout and responsive styling (HIGH)

- Screens respect safe areas (`react-native-safe-area-context`), including gesture navigation insets.
- Inputs are not covered by the keyboard (`KeyboardAvoidingView` or equivalent).
- No hardcoded pixel layouts that break with font scaling, density or orientation; touch targets follow `Docs/design/mobile.md`.

### Native modules and platform code (MEDIUM)

- Native module calls check availability and handle rejections.
- Platform-dependent APIs use `Platform.OS` or `.android.ts` / `.ios.ts` splits.

## Diagnostic Commands

Run from the repository root:

```bash
npm run types:check:mobile
npm run lint:check
npm run test:mobile
npm run mobile:doctor
```

## Output Format

```text
[SEVERITY] <title>
File: <path>:<line>
Issue: <what is wrong and why it matters>
Fix: <concrete change>
```

End with a summary table (CRITICAL / HIGH / MEDIUM / LOW counts) and a verdict.

## Approval Criteria

- **Approve**: no CRITICAL or HIGH issues.
- **Block**: any CRITICAL or HIGH issue must be fixed before merge.
