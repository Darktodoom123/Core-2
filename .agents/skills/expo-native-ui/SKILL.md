---
name: expo-native-ui
description: Build or restyle Core-2 Android field-client screens in packages/field-mobile (Expo dev client, Material 3) — safe areas, layout, text, shadows, controls, media, storage. Docs/design/mobile.md overrides it; iOS parts do not apply. Motion is animate-expo; networking is expo-data-fetching.
version: 1.1.1-core2
license: MIT
---

# Expo Native UI Guidelines

## Core-2 preamble (read first)

The Core-2 field client in `packages/field-mobile/` ships to **Android only**
(`"platforms": ["android"]` in `packages/field-mobile/app.json`) and follows
Android **Material 3** conventions. [Docs/design/mobile.md](../../../Docs/design/mobile.md)
is the design authority; when it and this skill disagree, mobile.md wins. Read
its "Skill guidance that does not apply" section before using anything below.

In Core-2:

- **No expo-router.** The client uses its own `AppNavigator`. Ignore every
  expo-router, Stack, tabs, `Color` from `expo-router`, and
  `expo-router/react-navigation` instruction in this skill and its references.
- **Icons** go only through `src/components/common/Icon.tsx`, which wraps
  `@expo/vector-icons` (`Ionicons`, `MaterialCommunityIcons`). SF Symbols,
  `expo-symbols`, and `expo-image` `sf:` sources do not apply.
- **Colors** come from the client's theme and the palette in mobile.md, not
  from `PlatformColor` or Apple semantic colors.
- **Builds** use `expo-dev-client`. Run the client with the root scripts
  `npm run mobile:start` and `npm run mobile:android`; see the
  `expo-dev-client` skill. Expo Go is not the workflow for this app.
- **Dependencies:** check `packages/field-mobile/package.json` before using a
  library. Several libraries this skill recommends (for example Reanimated,
  `expo-image`, `expo-haptics`, `expo-blur`, `expo-glass-effect`) are not
  installed. Do not add one without a clear need and the user's agreement.
- **File names and styling:** match the existing folder's naming and styling
  pattern instead of generic kebab-case or inline-styles-only conventions.

Sections or lines marked **iOS — not applicable to Core-2** are kept for
reference only.

## References

Consult as needed, applying the preamble above:

```
references/
  animations.md          Reanimated motion (not installed; mobile.md "Motion and haptics" governs)
  controls.md            Native controls; the iOS-only ones are marked
  gradients.md           CSS gradients via experimental_backgroundImage (New Arch only)
  icons.md               SF Symbols: iOS — not applicable to Core-2 (use Icon.tsx)
  media.md               Camera, audio, video, and file saving
  storage.md             SQLite, AsyncStorage, SecureStore
  visual-effects.md      Blur and liquid glass; liquid glass is iOS — not applicable to Core-2
  webgpu-three.md        3D graphics with WebGPU and Three.js (not used in Core-2)
```

## Running the App

Core-2 uses a development build (`expo-dev-client`), not Expo Go. Use the root
`mobile:*` scripts in `package.json`; for device and emulator work see the
`expo-dev-client` skill.

A custom native build is needed whenever native modules or native config
change (for example local Expo modules or config plugins). Rebuild after any
such change; a JavaScript-only change only needs Metro.

## Code Style

- Be cautious of unterminated strings. Ensure nested backticks are escaped; never forget to escape quotes correctly.
- Always use import statements at the top of the file.
- Never use special characters in file names.
- Match the relative import style used in `packages/field-mobile/src/` (no path aliases are configured in `packages/field-mobile/tsconfig.json`).

## Library Preferences

- Never use modules removed from React Native core, such as the core Picker, SafeAreaView, or AsyncStorage. (WebView comes from `react-native-webview`, which Core-2 uses deliberately.)
- Never use legacy expo-permissions.
- `expo-audio` not `expo-av`; `expo-video` not `expo-av`.
- `react-native-safe-area-context` not React Native SafeAreaView.
- `process.env.EXPO_OS` not `Platform.OS`.
- `React.use` not `React.useContext`.
- Never use intrinsic elements like `img` or `div` unless in a webview or Expo DOM component.
- **iOS — not applicable to Core-2:** `expo-image` `sf:` SF Symbol sources, `expo-glass-effect` liquid glass, `Color` from `expo-router`.

## Responsiveness

- Use flexbox instead of the Dimensions API.
- Always prefer `useWindowDimensions` over `Dimensions.get()` to measure screen size.
- Account for top and bottom safe-area insets with `react-native-safe-area-context`.
- When padding a ScrollView, use `contentContainerStyle` padding and gap instead of padding on the ScrollView itself (reduces clipping).
- **iOS — not applicable to Core-2:** `contentInsetAdjustmentBehavior="automatic"` (an iOS scroll-view prop).

## Behavior

- Add the `selectable` prop to `<Text/>` that shows data a user may copy, or error messages.
- Counters should use `{ fontVariant: 'tabular-nums' }` for alignment.
- Consider formatting large numbers like 1.4M or 38k.
- Haptics and motion: follow mobile.md "Motion and haptics", not this skill.
- System back must close the topmost layer first (mobile.md "Android behavior").

## Styling

Follow Material 3 conventions and mobile.md. Apple Human Interface Guidelines
do not apply to Core-2.

- Prefer flex gap over margin and padding styles.
- Prefer padding over margin where possible.
- Touch targets, type scale, spacing, and shape: use the values in mobile.md "Typography" and "Spacing, shape, and touch targets".
- **iOS — not applicable to Core-2:** `{ borderCurve: 'continuous' }`, stack-header titles, and native semantic colors via `Color.ios.*`.

## Colors

Use the Core-2 theme in `packages/field-mobile/src/theme/` and the color roles
in mobile.md "Color". Do not add hex literals outside the theme, and do not use
`PlatformColor` or the `Color` API from `expo-router`.

## Shadows

Follow the elevation and lip rules in mobile.md, using the `surfaceShadow` and `*Lip` color tokens in `packages/field-mobile/src/theme/tokens.ts`,
as "Spacing, shape, and touch targets" describes. Do not hand-write
new shadow values in screens.
