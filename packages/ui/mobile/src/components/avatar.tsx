import * as AvatarPrimitive from "@rn-primitives/avatar";
import * as React from "react";
import { View } from "react-native";

import { cn } from "@workspace/ui";

import { Text } from "./text";

function Avatar({
  className,
  ...props
}: AvatarPrimitive.RootProps & React.RefAttributes<AvatarPrimitive.RootRef>) {
  return (
    <AvatarPrimitive.Root
      className={cn(
        "relative flex size-9 shrink-0 overflow-hidden rounded-full",
        className,
      )}
      {...props}
    />
  );
}
function AvatarImage({
  className,
  ...props
}: AvatarPrimitive.ImageProps & React.RefAttributes<AvatarPrimitive.ImageRef>) {
  return (
    <AvatarPrimitive.Image
      className={cn("aspect-square size-full", className)}
      {...props}
    />
  );
}

function AvatarFallback({
  className,
  ...props
}: AvatarPrimitive.FallbackProps &
  React.RefAttributes<AvatarPrimitive.FallbackRef>) {
  return (
    <AvatarPrimitive.Fallback
      className={cn(
        "bg-muted border-border flex size-full flex-row items-center justify-center rounded-full border",
        className,
      )}
      {...props}
    />
  );
}
function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join("") || "?"
  );
}

function InitialsAvatar({
  name,
  className,
  textClassName,
}: {
  name: string;
  className?: string;
  textClassName?: string;
}) {
  const initials = getInitials(name);

  return (
    <View
      accessibilityLabel={name}
      className={cn(
        "bg-primary items-center justify-center rounded-xl",
        className,
      )}
    >
      <Text
        className={cn(
          "text-primary-foreground text-sm font-semibold",
          textClassName,
        )}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {initials}
      </Text>
    </View>
  );
}

export { Avatar, AvatarFallback, AvatarImage, InitialsAvatar };
