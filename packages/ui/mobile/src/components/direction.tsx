import { createContext, useContext } from "react";
import { StyleSheet, View } from "react-native";

import type { ViewProps } from "react-native";

type Direction = "ltr" | "rtl";

const DirectionContext = createContext<Direction>("ltr");

/**
 * Supplies the layout direction of the app's chosen language. The app sets
 * it once at the root; overlays read it back with `useDirection`.
 */
const DirectionProvider = DirectionContext.Provider;

const useDirection = () => useContext(DirectionContext);

/**
 * Re-applies the layout direction under a separate native root, such as a
 * React Native `Modal` or an iOS `FullWindowOverlay`, where a `direction`
 * set higher up may not reach.
 */
function DirectionRoot({
  style,
  fill = false,
  ...props
}: ViewProps & {
  /** Covers the whole root without taking part in layout (overlays). */
  fill?: boolean;
}) {
  const direction = useDirection();

  return (
    <View
      style={[
        fill ? StyleSheet.absoluteFill : { flex: 1 },
        { direction, pointerEvents: fill ? "box-none" : "auto" },
        style,
      ]}
      {...props}
    />
  );
}

export { DirectionProvider, DirectionRoot, useDirection };
export type { Direction };
