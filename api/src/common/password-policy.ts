import { BadRequestException } from '@nestjs/common';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_POLICY_HINT =
  'Use at least 12 characters including upper case, lower case, a number and a symbol.';

/**
 * Shared password policy. Used by registration, reset, create-password and
 * change-password so every entry point enforces the same rules.
 *
 * Never log or echo the supplied password.
 */
export function assertStrongPassword(passwordInput: string, confirmPassword?: string): string {
  const password = String(passwordInput || '');
  if (confirmPassword !== undefined && password !== String(confirmPassword || '')) {
    throw new BadRequestException('The two passwords do not match.');
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new BadRequestException(
      `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
    );
  }
  if (password.length > 128) {
    throw new BadRequestException('Password must not exceed 128 characters.');
  }
  if (
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    throw new BadRequestException(
      'Password must include upper case, lower case, a number and a symbol.',
    );
  }
  return password;
}
