"use client";

import { use } from "react";
import { NoticeForm } from "@/components/communications/notice-form";

export default function EditNoticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <NoticeForm noticeId={id} />;
}
