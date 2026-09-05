"use client";

import * as React from "react";
import { Tabs } from "@/components/ui/tabs";
import { useUrlState } from "@/hooks/use-url-state";

type UrlTabsProps<T extends string> = Omit<
  React.ComponentProps<typeof Tabs>,
  "defaultValue" | "value" | "onValueChange"
> & {
  defaultValue: T;
  values: readonly T[];
  param?: string;
};

/** Radix tabs whose selected peer view survives reload and back/forward. */
export function UrlTabs<const T extends string>({
  defaultValue,
  values,
  param = "view",
  ...props
}: UrlTabsProps<T>) {
  const [value, setValue] = useUrlState(param, defaultValue, values);
  return <Tabs value={value} onValueChange={(next) => setValue(next as T)} {...props} />;
}
