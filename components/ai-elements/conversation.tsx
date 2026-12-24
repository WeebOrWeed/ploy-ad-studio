"use client";

// Adapted from Vercel AI Elements' Conversation registry component (Apache-2.0).
import { clsx } from "clsx";
import type { ComponentProps } from "react";
import { StickToBottom } from "use-stick-to-bottom";

export function Conversation({ className, ...props }: ComponentProps<typeof StickToBottom>) {
  return <StickToBottom className={clsx("relative min-h-0 flex-1", className)}
    initial="instant" resize="smooth" role="log" {...props} />;
}

export function ConversationContent({ className, ...props }: ComponentProps<typeof StickToBottom.Content>) {
  return <StickToBottom.Content className={clsx("flex flex-col", className)} {...props} />;
}
