"use client";

import { use } from "react";
import { NoticeView } from "@/components/communications/notice-view";

export default function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <NoticeView noticeId={id} />;
}
