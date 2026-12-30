"use client";
import { useActorRef, useSelector } from "@xstate/react";
import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import { initialActiveGameControlsState } from "@/lib/matchControls";
import { syncActions, syncMachine } from "@/matchSync";

function useScope() {
  const actor = useActorRef(syncMachine);
  const actions = useMemo(() => syncActions(actor), [actor]);
  const [controls, setControls] = useState(initialActiveGameControlsState);
  return { actor, actions, controls, setControls };
}
const Context = createContext<ReturnType<typeof useScope> | null>(null);
export function MatchProvider({ children }: { children: ReactNode }) {
  const scope = useScope();
  return <Context value={scope}>{children}</Context>;
}
export function useMatch() {
  const value = useContext(Context);
  if (!value) throw Error("Missing match provider");
  return value;
}
export function useMatchSync() {
  return useSelector(useMatch().actor, (s) => s.context);
}
