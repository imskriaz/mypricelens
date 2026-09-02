"use client";

import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "@/components/ui/input-otp";

// Shared 6-digit one-time-code entry (passwordless auth).
export function OtpCodeInput({
  value,
  onChange,
  onComplete,
  disabled,
  id,
  ariaLabel = "One-time code",
}: {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
}) {
  return (
    <InputOTP
      id={id}
      maxLength={6}
      value={value}
      onChange={onChange}
      onComplete={onComplete}
      disabled={disabled}
      aria-label={ariaLabel}
      containerClassName="justify-start"
      render={({ slots }) => (
        <InputOTPGroup className="gap-1.5">
          {slots.map((slot, idx) => (
            <React.Fragment key={idx}>
              {idx === 3 ? <InputOTPSeparator /> : null}
              <InputOTPSlot index={idx} className="size-9 rounded-lg text-sm font-semibold" />
            </React.Fragment>
          ))}
        </InputOTPGroup>
      )}
    />
  );
}

import React from "react";
