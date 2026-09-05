-- Preserve a hashed password alongside a pending registration OTP. The value
-- is copied to User only after the OTP is verified; passwordless codes remain
-- NULL and continue to create OTP-only accounts.
ALTER TABLE "LoginCode" ADD COLUMN "passwordHash" TEXT;
