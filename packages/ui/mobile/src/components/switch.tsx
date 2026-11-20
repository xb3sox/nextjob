import * as SwitchPrimitives from "@rn-primitives/switch";

import { cn } from "@workspace/ui";

function Switch({
  className,
  ...props
}: SwitchPrimitives.RootProps & React.RefAttributes<SwitchPrimitives.RootRef>) {
  return (
    <SwitchPrimitives.Root
      className={cn(
        "flex h-7 w-12 shrink-0 flex-row items-center rounded-xl border border-transparent shadow-sm shadow-black/5",
        // The thumb sits at the start edge when off and the end edge when on,
        // so it follows the layout direction. A translateX would be physical
        // and push the thumb out of the track in Arabic.
        props.checked
          ? "bg-primary justify-end"
          : "bg-input dark:bg-input/80 justify-start",
        props.disabled && "opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitives.Thumb
        className={cn(
          "bg-background size-6 rounded-xl",
          props.checked ? "dark:bg-primary-foreground" : "dark:bg-foreground",
        )}
      />
    </SwitchPrimitives.Root>
  );
}

export { Switch };
