import { cn } from "@/lib/utils";

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-[6px] border border-rule bg-paper-3 px-1.5 font-mono text-[11px] font-semibold leading-none text-ink-2 shadow-[inset_0_-1px_0_var(--color-rule)] select-none in-data-[slot=tooltip-content]:border-rule-2 in-data-[slot=tooltip-content]:bg-paper-3 in-data-[slot=tooltip-content]:text-ink [&_svg:not([class*='size-'])]:size-3",
        className
      )}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
