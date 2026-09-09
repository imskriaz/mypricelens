"use client";

import { useEffect, useRef } from "react";
import intlTelInput, { type Iti } from "intl-tel-input";
import "./international-phone-input.css";
import { cn } from "@/lib/utils";

type InternationalPhoneInputProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  describedBy?: string;
  className?: string;
};

/** Country-aware telephone input that always reports the full E.164 number. */
export function InternationalPhoneInput({
  id,
  value,
  onChange,
  disabled = false,
  required = false,
  describedBy,
  className,
}: InternationalPhoneInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const instanceRef = useRef<Iti | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    const instance = intlTelInput(input, {
      initialCountry: "bd",
      countryOrder: ["bd", "in", "pk", "ae", "gb", "us"],
      separateDialCode: true,
      nationalMode: true,
      strictMode: true,
      autoPlaceholder: "polite",
      dropdownContainer: document.body,
      loadUtils: () => import("intl-tel-input/utils"),
    });
    instanceRef.current = instance;

    if (value) instance.setNumber(value);

    const publishNumber = () => {
      const internationalNumber = instance.getNumber();
      onChangeRef.current(internationalNumber || input.value);
    };
    input.addEventListener("input", publishNumber);
    input.addEventListener("countrychange", publishNumber);

    return () => {
      input.removeEventListener("input", publishNumber);
      input.removeEventListener("countrychange", publishNumber);
      instance.destroy();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = instanceRef.current;
    if (!instance || document.activeElement === inputRef.current) return;
    if (value !== instance.getNumber()) instance.setNumber(value);
  }, [value]);

  useEffect(() => {
    instanceRef.current?.setDisabled(disabled);
  }, [disabled]);

  return (
    <div className={cn("pl-intl-phone", className)}>
      <input
        ref={inputRef}
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        defaultValue={value}
        required={required}
        disabled={disabled}
        aria-describedby={describedBy}
        className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
      />
    </div>
  );
}
