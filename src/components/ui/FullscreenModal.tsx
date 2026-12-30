"use client";
import { type ComponentProps, createContext, useContext } from "react";
import { Picker } from "./Court";
export const EventStep = createContext(false);
export function FullscreenModal(props: ComponentProps<typeof Picker>) {
  const step = useContext(EventStep);
  if (!props.isOpen) return null;
  return step ? (
    <>
      <h3>{props.title}</h3>
      {props.children}
    </>
  ) : (
    <Picker {...props} />
  );
}
