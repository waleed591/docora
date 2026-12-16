"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getAccountState, refreshAccount, subscribeAccount, type AccountState } from "@/lib/account-api";

const LOADING: AccountState = { status: "loading" };

/** Who is signed in. The first caller asks the server, and everyone shares the answer. */
export function useAccount(): AccountState {
  const value = useSyncExternalStore(subscribeAccount, getAccountState, () => LOADING);
  useEffect(() => {
    if (getAccountState().status === "loading") void refreshAccount();
  }, []);
  return value;
}