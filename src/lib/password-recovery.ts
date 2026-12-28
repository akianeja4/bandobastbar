export function passwordRecoveryError(password: string, confirmation: string): string | null {
  if (password.length < 12) return "Use a password of at least 12 characters.";
  if (password !== confirmation) return "Passwords do not match.";
  return null;
}