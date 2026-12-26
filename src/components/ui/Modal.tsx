"use client";

import * as React from "react";
import { BottomSheet } from "./BottomSheet";

/**
 * Shared Modal wrapper for all portal overlays so every dialog uses one
 * solid opaque surface, dimmed backdrop, scroll lock, Escape close, and
 * mobile-friendly BottomSheet presentation below 640px.
 */
export function Modal({
  open,
  title,
  description,
  onClose,
  maxWidthClass = "sm:max-w-lg",
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  return (
    <BottomSheet
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      maxWidthClass={maxWidthClass}
    >
      {children}
    </BottomSheet>
  );
}
