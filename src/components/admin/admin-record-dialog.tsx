"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type AdminRecordField<T extends Record<string, unknown>> = {
  key: keyof T & string;
  label: string;
  type?: "text" | "email" | "url" | "number" | "textarea" | "select" | "checkbox";
  placeholder?: string;
  description?: string;
  options?: { value: string; label: string }[];
  disabled?: boolean;
  /** Render a specialised editor while retaining the dialog's layout. */
  render?: (value: T[keyof T], setValue: (value: unknown) => void) => ReactNode;
};

/**
 * Shared editing shell for admin records. The caller owns the draft and all
 * mutations, which keeps API-specific actions (approve, reject, sync, etc.) in
 * the record's feature component while giving every editor the same modal UX.
 */
export function AdminRecordDialog<T extends Record<string, unknown>>({
  open,
  onOpenChange,
  title,
  description,
  value,
  fields,
  onChange,
  onSubmit,
  submitLabel = "Save changes",
  busy = false,
  footerActions,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  value: T;
  fields?: AdminRecordField<T>[];
  onChange?: (key: keyof T & string, value: unknown) => void;
  onSubmit?: () => void | Promise<void>;
  submitLabel?: string;
  busy?: boolean;
  footerActions?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const update = (field: AdminRecordField<T>, next: unknown) => onChange?.(field.key, next);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className={cn("max-h-[92vh] overflow-y-auto sm:max-w-2xl", className)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy) void onSubmit?.();
          }}
        >
          {fields?.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map((field) => {
                const id = `admin-record-${field.key}`;
                const fieldValue = value[field.key];
                const setValue = (next: unknown) => update(field, next);
                if (field.render) {
                  return <div key={field.key} className="space-y-1.5">{field.render(fieldValue, setValue)}</div>;
                }
                if (field.type === "checkbox") {
                  return (
                    <label key={field.key} htmlFor={id} className="flex items-center gap-2 rounded-md border p-2.5 text-sm sm:col-span-2">
                      <Checkbox id={id} checked={fieldValue === true} onCheckedChange={(checked) => setValue(checked === true)} disabled={field.disabled || busy} />
                      <span>{field.label}</span>
                    </label>
                  );
                }
                return (
                  <div key={field.key} className={cn("space-y-1.5", field.type === "textarea" && "sm:col-span-2")}>
                    <Label htmlFor={id}>{field.label}</Label>
                    {field.type === "textarea" ? (
                      <Textarea id={id} rows={4} value={String(fieldValue ?? "")} onChange={(event) => setValue(event.target.value)} placeholder={field.placeholder} disabled={field.disabled || busy} />
                    ) : field.type === "select" ? (
                      <select id={id} value={String(fieldValue ?? "")} onChange={(event) => setValue(event.target.value)} disabled={field.disabled || busy} className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 flex h-9 w-full rounded-md border px-3 py-1 text-sm outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50">
                        {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    ) : (
                      <Input id={id} type={field.type ?? "text"} value={field.type === "number" && fieldValue == null ? "" : String(fieldValue ?? "")} onChange={(event) => setValue(field.type === "number" ? (event.target.value === "" ? null : Number(event.target.value)) : event.target.value)} placeholder={field.placeholder} disabled={field.disabled || busy} />
                    )}
                    {field.description ? <p className="text-[11px] text-muted-foreground">{field.description}</p> : null}
                  </div>
                );
              })}
            </div>
          ) : null}
          {children}
          {(footerActions || onSubmit) ? (
            <DialogFooter>
              {footerActions}
              {onSubmit ? <Button type="submit" disabled={busy}>{busy ? "Saving…" : submitLabel}</Button> : null}
            </DialogFooter>
          ) : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
