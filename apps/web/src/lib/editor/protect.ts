// These match the server (app/api/edit_tools.py) and the Protect tool.
export const MIN_PASSWORD = 4;
export const MAX_PASSWORD = 128;

/** A message if the password can't be used, or null if it can. */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password.length > MAX_PASSWORD) return `Use at most ${MAX_PASSWORD} characters.`;
  if (password.trim() === "") return "A password can't be only spaces.";
  if (/[\u0000-\u001f\u007f]/.test(password)) return "A password can't contain control characters.";
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}