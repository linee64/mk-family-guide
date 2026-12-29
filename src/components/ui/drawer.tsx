"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";

export function Drawer({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open ? (
        <div className="ui-drawer-root">
          <motion.button
            type="button"
            className="ui-drawer-backdrop"
            aria-label="Закрыть"
            onClick={onClose}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
          />
          <motion.aside
            className="ui-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={reduce ? false : { x: "100%" }}
            animate={{ x: 0 }}
            exit={reduce ? undefined : { x: "100%" }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            <div className="ui-drawer-head">
              <h2>{title}</h2>
              <button type="button" className="ui-icon-btn" onClick={onClose} aria-label="Закрыть панель">
                <X size={18} />
              </button>
            </div>
            <div className="ui-drawer-body">{children}</div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
