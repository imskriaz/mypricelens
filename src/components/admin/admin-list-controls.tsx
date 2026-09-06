"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

/** A small, controlled selection model shared by admin lists and tables. */
export function useAdminSelection<T extends string>(ids: readonly T[]) {
  const [selectedIds, setSelectedIds] = useState<Set<T>>(() => new Set());
  const idSet = useMemo(() => new Set(ids), [ids]);

  // Keep selection valid after filtering, pagination, or a refresh.
  useEffect(() => {
    setSelectedIds((current) => {
      const next = new Set<T>();
      current.forEach((id) => { if (idSet.has(id)) next.add(id); });
      return next.size === current.size ? current : next;
    });
  }, [idSet]);

  const allSelected = ids.length > 0 && selectedIds.size === ids.length;
  const partiallySelected = selectedIds.size > 0 && !allSelected;
  const toggle = (id: T) => setSelectedIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleAll = () => setSelectedIds((current) => {
    if (ids.length > 0 && current.size === ids.length) return new Set();
    return new Set(ids);
  });
  const clear = () => setSelectedIds(new Set());

  return { selectedIds, selectedCount: selectedIds.size, allSelected, partiallySelected, toggle, toggleAll, clear, isSelected: (id: T) => selectedIds.has(id) };
}

export type AdminBulkAction = { value: string; label: string; destructive?: boolean };

export function AdminListControls({
  selectedCount,
  totalCount,
  allSelected,
  partiallySelected,
  onToggleAll,
  onClear,
  actions = [],
  onBulkAction,
  busy = false,
  addLabel,
  onAdd,
  className,
}: {
  selectedCount: number;
  totalCount: number;
  allSelected: boolean;
  partiallySelected?: boolean;
  onToggleAll: () => void;
  onClear?: () => void;
  actions?: AdminBulkAction[];
  onBulkAction?: (action: string) => void | Promise<void>;
  busy?: boolean;
  addLabel?: string;
  onAdd?: () => void;
  className?: string;
}) {
  const [action, setAction] = useState("");
  const canApply = selectedCount > 0 && !!action && !busy;

  return (
    <div className={cn("flex min-h-10 flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-2.5 py-2", className)} role="toolbar" aria-label="List actions">
      <label className="flex shrink-0 items-center gap-2 text-xs font-medium">
        <Checkbox
          checked={partiallySelected ? "indeterminate" : allSelected}
          onCheckedChange={onToggleAll}
          disabled={busy || totalCount === 0}
          aria-label={allSelected ? "Clear all selections" : "Select all rows"}
        />
        <span>{selectedCount ? `${selectedCount} selected` : "Select all"}</span>
      </label>
      {selectedCount > 0 && onClear ? (
        <Button type="button" size="sm" variant="ghost" className="h-7 rounded-full px-2 text-xs" onClick={onClear} disabled={busy}>
          <X className="size-3" /> Clear
        </Button>
      ) : null}
      {actions.length ? (
        <div className="ml-auto flex items-center gap-1.5">
          <select
            value={action}
            onChange={(event) => setAction(event.target.value)}
            disabled={selectedCount === 0 || busy}
            aria-label="Bulk action"
            className="h-8 rounded-md border bg-background px-2 text-xs font-medium disabled:opacity-50"
          >
            <option value="">Bulk action…</option>
            {actions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <Button
            type="button"
            size="sm"
            variant={actions.find((item) => item.value === action)?.destructive ? "destructive" : "outline"}
            className="h-8 rounded-full px-3 text-xs"
            disabled={!canApply}
            onClick={async () => { if (onBulkAction && action) { await onBulkAction(action); setAction(""); } }}
          >
            <Check className="size-3.5" /> Apply
          </Button>
        </div>
      ) : null}
      {addLabel && onAdd ? (
        <Button type="button" size="sm" className="h-8 rounded-full px-3 text-xs" onClick={onAdd} disabled={busy}>
          <Plus className="size-3.5" /> {addLabel}
        </Button>
      ) : null}
    </div>
  );
}

/** Header checkbox for tables that already provide their own toolbar layout. */
export function AdminHeaderCheckbox({ checked, indeterminate, onChange, label = "Select all rows", disabled = false }: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  label?: string;
  disabled?: boolean;
}) {
  return <Checkbox checked={indeterminate ? "indeterminate" : checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} />;
}
