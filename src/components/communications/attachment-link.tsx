import { Paperclip } from "lucide-react";

export function AttachmentLink({
  href,
  fileName,
  mimeType,
}: {
  href: string;
  fileName: string;
  mimeType?: string;
}) {
  const image = mimeType?.startsWith("image/");

  return (
    <a
      className="mt-1 flex max-w-full items-center gap-2 rounded-lg border border-black/10 bg-black/5 px-2.5 py-2 text-sm no-underline"
      href={href}
    >
      <Paperclip className="size-4 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate font-medium">{fileName}</span>
        <span className="block text-[11px] opacity-70">{image ? "Photo" : "File"} · Tap to download</span>
      </span>
    </a>
  );
}
