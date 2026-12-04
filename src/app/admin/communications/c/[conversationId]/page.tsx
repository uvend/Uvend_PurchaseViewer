"use client";

import { use } from "react";
import { Inbox } from "@/components/communications/inbox";

export default function ConversationPage({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = use(params);
  return <Inbox conversationId={conversationId} />;
}
