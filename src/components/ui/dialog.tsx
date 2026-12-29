"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

export function Dialog({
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
  if (!open) return null;
  return (
    <AnimatePresence>
      <div className="ui-dialog-root">
        <motion.button
          type="button"
          className="ui-drawer-backdrop"
          aria-label="Закрыть"
          onClick={onClose}
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
        />
        <motion.div
          className="ui-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h2>{title}</h2>
          {children}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
