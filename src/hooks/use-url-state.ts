"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Keeps a compact view/filter choice in the current URL while preserving all
 * unrelated query parameters. The default value is omitted from the URL.
 */
export function useUrlState<const T extends string>(
  key: string,
  defaultValue: T,
  allowedValues: readonly T[],
): readonly [T, (value: T) => void] {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidate = searchParams.get(key);
  const value = allowedValues.includes(candidate as T) ? (candidate as T) : defaultValue;

  const setValue = useCallback(
    (nextValue: T) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextValue === defaultValue) params.delete(key);
      else params.set(key, nextValue);
      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [defaultValue, key, pathname, router, searchParams],
  );

  return [value, setValue] as const;
}
