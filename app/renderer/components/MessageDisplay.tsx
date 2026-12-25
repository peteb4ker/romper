import {
  CheckCircleIcon,
  InfoIcon,
  WarningCircleIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react";
import React, { useContext } from "react";

import type {
  DisplayMessage,
  MessageType,
} from "./hooks/shared/useMessageDisplay";

import { MessageDisplayContext } from "./MessageDisplayContext";

const TYPE_STYLES: Record<
  MessageType,
  { className: string; icon: React.ReactNode }
> = {
  error: {
    className: "border-accent-danger/40",
    icon: (
      <WarningCircleIcon
        className="text-accent-danger"
        size={16}
        weight="fill"
      />
    ),
  },
  info: {
    className: "border-border-default",
    icon: <InfoIcon className="text-text-tertiary" size={16} weight="fill" />,
  },
  success: {
    className: "border-border-default",
    icon: (
      <CheckCircleIcon
        className="text-accent-success"
        size={16}
        weight="fill"
      />
    ),
  },
  warning: {
    className: "border-accent-warning/40",
    icon: (
      <WarningIcon className="text-accent-warning" size={16} weight="fill" />
    ),
  },
};

const MessageToast: React.FC<{
  message: DisplayMessage;
  onDismiss: (id: number) => void;
}> = ({ message, onDismiss }) => {
  const style = TYPE_STYLES[message.type];
  return (
    <div
      className={`flex items-start gap-2.5 px-3 py-2.5 rounded-lg border bg-surface-2 text-text-primary shadow-[0_8px_24px_rgba(0,0,0,0.16)] text-[13px] leading-5 pointer-events-auto ${style.className}`}
      data-testid={`message-${message.type}`}
      role={message.type === "error" ? "alert" : "status"}
    >
      <span className="flex-shrink-0 mt-0.5">{style.icon}</span>
      <span className="flex-1 break-words">{message.text}</span>
      <button
        aria-label="Dismiss message"
        className="flex-shrink-0 opacity-60 hover:opacity-100 transition-opacity"
        onClick={() => onDismiss(message.id)}
      >
        <XIcon size={14} />
      </button>
    </div>
  );
};

/**
 * Renders the central message funnel's toast stack (top-right). Reads from
 * MessageDisplayContext; renders nothing when there are no active messages.
 */
const MessageDisplay: React.FC = () => {
  const ctx = useContext(MessageDisplayContext);
  if (!ctx || ctx.messages.length === 0) return null;

  return (
    <div
      className="fixed top-3 right-3 z-50 flex flex-col gap-2 w-80 max-w-[90vw] pointer-events-none"
      data-testid="message-display"
    >
      {ctx.messages.map((message) => (
        <MessageToast
          key={message.id}
          message={message}
          onDismiss={ctx.dismissMessage}
        />
      ))}
    </div>
  );
};

export default MessageDisplay;
