import { API_URL } from "@/lib/api";

export interface AccountUsage {
  ai_used: number;
  ai_limit: number;
  ai_minute_limit: number;
}

export interface AccountUser {
  email: string;
  csrf: string;
  /** Whether the email address has been confirmed. */
  verified: boolean;
  /** True when the server can send email, so a confirmed address is needed for outside-AI tools. */
  email_required: boolean;
  usage: AccountUsage;
}

export type AccountState = { status: "loading" } | { status: "anonymous" } | { status: "signed-in"; user: AccountUser };

let state: AccountState = { status: "loading" };
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

function publish(next: AccountState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export const getAccountState = () => state;

export function subscribeAccount(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The CSRF token for the current session. Sent with every state-changing request. */
export const csrfToken = () => (state.status === "signed-in" ? state.user.csrf : null);

async function call<T>(path: string, method: "GET" | "POST", body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = csrfToken();
  if (token && method !== "GET") headers["X-CSRF-Token"] = token;
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (data as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(message ?? "Something went wrong. Please try again.");
  }
  return data as T;
}

/** Asks the server who is signed in. Several callers at once share one request. */
export function refreshAccount(): Promise<void> {
  if (!loading) {
    loading = call<{ user: AccountUser | null }>("/api/account/me", "GET")
      .then(({ user }) => publish(user ? { status: "signed-in", user } : { status: "anonymous" }))
      .catch(() => publish({ status: "anonymous" }))
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}

export async function signIn(email: string, password: string): Promise<void> {
  const { user } = await call<{ user: AccountUser }>("/api/account/login", "POST", { email, password });
  publish({ status: "signed-in", user });
}

export async function register(email: string, password: string): Promise<void> {
  const { user } = await call<{ user: AccountUser }>("/api/account/register", "POST", { email, password });
  publish({ status: "signed-in", user });
}

export async function signOut(): Promise<void> {
  await call("/api/account/logout", "POST", {});
  publish({ status: "anonymous" });
}

export async function changePassword(current: string, next: string): Promise<void> {
  const { user } = await call<{ user: AccountUser }>("/api/account/password", "POST", { current, new: next });
  publish({ status: "signed-in", user });
}

export async function deleteAccount(password: string): Promise<void> {
  await call("/api/account/delete", "POST", { password });
  publish({ status: "anonymous" });
}

/** Confirms an address from the emailed link. Works signed out, and refreshes the page's idea of who is signed in. */
export async function verifyEmail(token: string): Promise<void> {
  await call("/api/account/verify", "POST", { token });
  await refreshAccount();
}

/** Returns true if the address was already confirmed. */
export async function resendVerification(): Promise<boolean> {
  const { already } = await call<{ ok: boolean; already: boolean }>("/api/account/resend-verification", "POST", {});
  if (already) await refreshAccount();
  return already;
}

export async function forgotPassword(email: string): Promise<void> {
  await call("/api/account/forgot", "POST", { email });
}

export async function resetPassword(token: string, password: string): Promise<void> {
  await call("/api/account/reset", "POST", { token, password });
  publish({ status: "anonymous" });
}