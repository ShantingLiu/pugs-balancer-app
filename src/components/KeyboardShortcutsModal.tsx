import { Keyboard } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { APP_SHORTCUTS, type ShortcutDefinition } from "@utils/shortcuts";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SECTIONS: readonly ShortcutDefinition["section"][] = [
  "Workspace",
  "Roster",
  "General",
];

/** Clean keyboard shortcuts cheat sheet powered by shadcn Base UI Dialog + Kbd. */
export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="inline-flex items-center gap-2">
            <Keyboard className="size-4 text-sky-ink" aria-hidden="true" />
            <span>Keyboard Shortcuts</span>
          </DialogTitle>
          <DialogDescription>
            Quick navigation and match actions. Shortcuts pause while typing in inputs.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 pt-1">
          {SECTIONS.map((section, idx) => {
            const items = APP_SHORTCUTS.filter((s) => s.section === section);
            return (
              <div key={section} className="flex flex-col gap-2">
                {idx > 0 && <Separator className="mb-1" />}
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  {section}
                </div>
                <div className="flex flex-col gap-1.5">
                  {items.map((item) => (
                    <div
                      key={`${section}-${item.keys.join("+")}`}
                      className="flex items-center justify-between gap-3 py-1 text-xs"
                    >
                      <span className="text-ink-2 font-medium">{item.label}</span>
                      <KbdGroup>
                        {item.keys.map((key) => (
                          <Kbd key={key}>{key}</Kbd>
                        ))}
                      </KbdGroup>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
