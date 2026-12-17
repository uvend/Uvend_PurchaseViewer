"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCheck, Paperclip, Search, Send, SquarePen, X } from "lucide-react";
import { AttachmentLink } from "@/components/communications/attachment-link";
import { CommsFrame } from "@/components/communications/comms-frame";
import { SitePending } from "@/components/site-loading";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

type Person = { id: string; name: string | null; username: string | null; role?: string; lastReadAt?: string | null };

type ConversationSummary = {
  id: string;
  kind: "DIRECT" | "GROUP" | "DEPARTMENT";
  title: string;
  preview: string;
  unread: number;
  updatedAt: string;
};

type MessageRow = {
  id: string;
  kind: string;
  body: string;
  deleted: boolean;
  editedAt: string | null;
  createdAt: string;
  sender: Person | null;
  attachments: { id: string; fileName: string; mimeType: string }[];
  replyTo: { id: string; body: string; sender: Person | null } | null;
  readBy: Person[];
};

type ConversationDetail = {
  id: string;
  kind: "DIRECT" | "GROUP" | "DEPARTMENT";
  name: string | null;
  description: string | null;
  myRole: "ADMIN" | "MEMBER";
  members: Person[];
};

async function readFile(file: File) {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  return { fileName: file.name, mimeType: file.type || "application/octet-stream", base64 };
}

function label(person: Person | null | undefined) {
  return person?.name || person?.username || "Employee";
}

const avatarColors = ["#00a884", "#53bdeb", "#e542a3", "#7f66ff", "#ffb100", "#06cf9c", "#ff6b6b"];

function avatarColor(name: string) {
  let hash = 0;
  for (const char of name) {
    hash = (hash + char.charCodeAt(0)) % avatarColors.length;
  }
  return avatarColors[hash] ?? avatarColors[0];
}

function clock(value: string) {
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function listTime(value: string) {
  const date = new Date(value);
  const diff = (startOfDay(new Date()) - startOfDay(date)) / 86400000;
  if (diff === 0) {
    return clock(value);
  }
  if (diff === 1) {
    return "Yesterday";
  }
  return date.toLocaleDateString([], { day: "numeric", month: "short" });
}

function dayLabel(value: string) {
  const date = new Date(value);
  const diff = (startOfDay(new Date()) - startOfDay(date)) / 86400000;
  if (diff === 0) {
    return "Today";
  }
  if (diff === 1) {
    return "Yesterday";
  }
  return date.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

function Avatar({ name, size = "size-12" }: { name: string; size?: string }) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-full text-sm font-semibold text-white", size)}
      style={{ backgroundColor: avatarColor(name) }}
    >
      {initials(name) || "U"}
    </span>
  );
}

export function Inbox({ conversationId }: { conversationId?: string }) {
  const router = useRouter();
  const [me, setMe] = useState("");
  const [query, setQuery] = useState("");
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [listReady, setListReady] = useState(false);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [peopleQuery, setPeopleQuery] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [groupName, setGroupName] = useState("");
  const [selectedPeople, setSelectedPeople] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [rename, setRename] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMode, setComposeMode] = useState<"chat" | "group">("chat");
  const [infoOpen, setInfoOpen] = useState(false);
  const [picked, setPicked] = useState<Person[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const restoreScroll = useRef<number | null>(null);

  const loadList = useCallback(async () => {
    const response = await fetch(`/api/communications/conversations?q=${encodeURIComponent(query)}`);
    if (!response.ok) {
      setListReady(true);
      return;
    }
    const data = (await response.json()) as { conversations: ConversationSummary[] };
    setConversations(data.conversations);
    setListReady(true);
  }, [query]);

  const loadThread = useCallback(async (after?: string) => {
    if (!conversationId) {
      setDetail(null);
      setMessages([]);
      setNextCursor(null);
      return;
    }

    const messageUrl = after
      ? `/api/communications/conversations/${conversationId}/messages?after=${encodeURIComponent(after)}`
      : `/api/communications/conversations/${conversationId}/messages`;
    const [conversationResponse, messageResponse] = await Promise.all([
      fetch(`/api/communications/conversations/${conversationId}`),
      fetch(messageUrl),
    ]);

    if (conversationResponse.status === 401 || messageResponse.status === 401) {
      router.push("/login");
      return;
    }
    if (!conversationResponse.ok || !messageResponse.ok) {
      const data = (await messageResponse.json().catch(() => ({}))) as { error?: string };
      setError(data.error || "Could not open this conversation.");
      return;
    }

    const conversationData = (await conversationResponse.json()) as { conversation: ConversationDetail };
    const messageData = (await messageResponse.json()) as { messages: MessageRow[]; nextCursor: string | null };
    setDetail(conversationData.conversation);
    if (!after) {
      setNextCursor(messageData.nextCursor);
    }
    setMessages((current) => {
      if (!after) {
        return messageData.messages;
      }
      const known = new Set(current.map((message) => message.id));
      const fresh = messageData.messages.filter((message) => !known.has(message.id));
      return fresh.length ? [...current, ...fresh] : current;
    });
    await fetch(`/api/communications/conversations/${conversationId}/read`, { method: "POST" });
  }, [conversationId, router]);

  useEffect(() => {
    void fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { user?: { userId?: string } } | null) => setMe(data?.user?.userId ?? ""));
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    void loadThread();
  }, [loadThread]);

  useEffect(() => {
    if (!conversationId) {
      return;
    }
    const timer = window.setInterval(() => {
      const latest = messages.at(-1)?.createdAt;
      void loadThread(latest);
      void loadList();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [conversationId, loadList, loadThread, messages]);

  useEffect(() => {
    if (peopleQuery.trim().length < 1) {
      setPeople([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetch(`/api/communications/people?q=${encodeURIComponent(peopleQuery)}`)
        .then((response) => (response.ok ? response.json() : { people: [] }))
        .then((data: { people: Person[] }) => setPeople(data.people));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [peopleQuery]);

  useEffect(() => {
    setComposeOpen(false);
    setInfoOpen(false);
    restoreScroll.current = null;
  }, [conversationId]);

  const latestMessageId = messages.at(-1)?.id;
  useEffect(() => {
    const node = scroller.current;
    if (!node) {
      return;
    }
    if (restoreScroll.current != null) {
      node.scrollTop += node.scrollHeight - restoreScroll.current;
      restoreScroll.current = null;
      return;
    }
    node.scrollTop = node.scrollHeight;
  }, [conversationId, latestMessageId, messages.length]);

  async function send(file?: File) {
    if (!conversationId || (!draft.trim() && !file)) {
      return;
    }
    setError("");
    const attachment = file ? await readFile(file) : undefined;
    const response = await fetch(`/api/communications/conversations/${conversationId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: draft, attachment }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error || "Could not send.");
      return;
    }
    setDraft("");
    await loadThread();
    await loadList();
  }

  async function startDirect(userId: string) {
    const response = await fetch("/api/communications/conversations/direct", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    const data = (await response.json()) as { conversation?: { id: string }; error?: string };
    if (!response.ok || !data.conversation) {
      setError(data.error || "Could not open a conversation.");
      return;
    }
    router.push(`/admin/communications/c/${data.conversation.id}`);
  }

  async function startGroup() {
    const response = await fetch("/api/communications/conversations/group", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: groupName, memberIds: selectedPeople }),
    });
    const data = (await response.json()) as { conversation?: { id: string }; error?: string };
    if (!response.ok || !data.conversation) {
      setError(data.error || "Could not create the group.");
      return;
    }
    setGroupName("");
    setSelectedPeople([]);
    setPicked([]);
    setComposeOpen(false);
    router.push(`/admin/communications/c/${data.conversation.id}`);
  }

  async function saveEdit(messageId: string) {
    const response = await fetch(`/api/communications/messages/${messageId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: editText }),
    });
    if (response.ok) {
      setEditing(null);
      await loadThread();
    }
  }

  async function removeMessage(messageId: string) {
    await fetch(`/api/communications/messages/${messageId}`, { method: "DELETE" });
    await loadThread();
  }

  async function loadOlder() {
    if (!conversationId || !nextCursor) {
      return;
    }
    const previousHeight = scroller.current?.scrollHeight ?? null;
    const response = await fetch(`/api/communications/conversations/${conversationId}/messages?cursor=${encodeURIComponent(nextCursor)}`);
    if (response.ok && previousHeight != null) {
      restoreScroll.current = previousHeight;
    }
    if (!response.ok) {
      return;
    }
    const data = (await response.json()) as { messages: MessageRow[]; nextCursor: string | null };
    setNextCursor(data.nextCursor);
    setMessages((current) => {
      const known = new Set(current.map((message) => message.id));
      return [...data.messages.filter((message) => !known.has(message.id)), ...current];
    });
  }

  async function renameGroup() {
    if (!conversationId || !rename.trim()) {
      return;
    }
    await fetch(`/api/communications/conversations/${conversationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: rename }),
    });
    setRename("");
    await loadThread();
    await loadList();
  }

  async function setMemberRole(userId: string, role: "ADMIN" | "MEMBER") {
    if (!conversationId) {
      return;
    }
    await fetch(`/api/communications/conversations/${conversationId}/members/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    await loadThread();
  }

  async function leaveGroup() {
    if (!conversationId) {
      return;
    }
    await fetch(`/api/communications/conversations/${conversationId}/members/${me}`, { method: "DELETE" });
    router.push("/admin/communications");
  }

  async function addMember(userId: string) {
    if (!conversationId) {
      return;
    }
    await fetch(`/api/communications/conversations/${conversationId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userIds: [userId] }),
    });
    await loadThread();
  }

  const title = detail?.name || conversations.find((item) => item.id === conversationId)?.title || "Messages";
  const statusLine =
    detail?.kind === "DIRECT"
      ? "Direct chat"
      : detail
        ? detail.members.map((member) => (member.id === me ? "You" : label(member))).join(", ")
        : "";

  function openCompose(mode: "chat" | "group") {
    setComposeMode(mode);
    setComposeOpen(true);
    setPeopleQuery("");
    setPeople([]);
  }

  function togglePerson(person: Person) {
    setSelectedPeople((current) => (current.includes(person.id) ? current.filter((id) => id !== person.id) : [...current, person.id]));
    setPicked((current) => (current.some((item) => item.id === person.id) ? current.filter((item) => item.id !== person.id) : [...current, person]));
  }

  return (
    <CommsFrame fill subtitle="Company messages" title="Messages">
      <SitePending pending={!listReady} />
      <div className="flex min-h-0 flex-1 flex-col bg-chat-panel">
        {error ? <p className="shrink-0 bg-destructive/10 px-4 py-2 text-sm text-destructive">{error}</p> : null}
        <div className="flex min-h-0 flex-1">
        <section
          className={cn(
            "relative min-h-0 w-full flex-col bg-chat-panel lg:w-[340px] lg:max-w-[340px] lg:shrink-0 lg:border-r lg:border-border",
            conversationId ? "hidden lg:flex" : "flex",
          )}
        >
          <div className="flex h-[60px] shrink-0 items-center justify-between bg-chat-header px-4">
            <p className="text-xl font-medium">Chats</p>
            <button
              aria-label="New chat"
              className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-chat-row"
              onClick={() => openCompose("chat")}
              type="button"
            >
              <SquarePen className="size-5" />
            </button>
          </div>
          <label className="relative block shrink-0 px-3 py-2">
            <Search className="pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              className="w-full rounded-lg bg-chat-header py-2 pr-3 pl-10 text-sm outline-none"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              value={query}
            />
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {conversations.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground">No chats yet. Start one with the pencil.</p> : null}
            {conversations.map((conversation) => (
              <Link
                className={cn("flex items-center gap-3 px-3 hover:bg-chat-row", conversation.id === conversationId && "bg-chat-row")}
                href={`/admin/communications/c/${conversation.id}`}
                key={conversation.id}
              >
                <Avatar name={conversation.title} />
                <span className="min-w-0 flex-1 border-b border-border py-3">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[15px] font-medium">{conversation.title}</span>
                    <span className={cn("shrink-0 text-xs", conversation.unread > 0 ? "text-chat-accent" : "text-muted-foreground")}>
                      {listTime(conversation.updatedAt)}
                    </span>
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="truncate text-sm text-muted-foreground">{conversation.preview || "No messages yet"}</span>
                    {conversation.unread > 0 ? (
                      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-chat-accent px-1.5 text-[11px] font-medium text-chat-accent-foreground">
                        {conversation.unread}
                      </span>
                    ) : null}
                  </span>
                </span>
              </Link>
            ))}
          </div>
          {composeOpen ? (
            <div className="absolute inset-0 z-10 flex flex-col bg-chat-panel">
              <div className="flex h-[60px] shrink-0 items-center gap-2 bg-chat-header px-2">
                <button
                  aria-label="Close"
                  className="grid size-10 place-items-center rounded-full hover:bg-chat-row"
                  onClick={() => (composeMode === "group" ? setComposeMode("chat") : setComposeOpen(false))}
                  type="button"
                >
                  <ArrowLeft className="size-5" />
                </button>
                <p className="text-lg font-medium">{composeMode === "group" ? "New group" : "New chat"}</p>
              </div>
              {composeMode === "group" ? (
                <div className="shrink-0 space-y-2 px-3 py-3">
                  <input
                    className="w-full rounded-lg bg-chat-header px-3 py-2 text-sm outline-none"
                    onChange={(event) => setGroupName(event.target.value)}
                    placeholder="Group name"
                    value={groupName}
                  />
                  {picked.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {picked.map((person) => (
                        <button
                          className="inline-flex items-center gap-1 rounded-full bg-chat-header px-2 py-1 text-xs"
                          key={person.id}
                          onClick={() => togglePerson(person)}
                          type="button"
                        >
                          {label(person)}
                          <X className="size-3" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <button className="mx-3 mt-2 rounded-lg px-3 py-3 text-left text-sm hover:bg-chat-row" onClick={() => openCompose("group")} type="button">
                  New group
                </button>
              )}
              <label className="relative block shrink-0 px-3 py-2">
                <Search className="pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  className="w-full rounded-lg bg-chat-header py-2 pr-3 pl-10 text-sm outline-none"
                  onChange={(event) => setPeopleQuery(event.target.value)}
                  placeholder="Search name"
                  value={peopleQuery}
                />
              </label>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {people.map((person) => (
                  <button
                    className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-chat-row"
                    key={person.id}
                    onClick={() => (composeMode === "group" ? togglePerson(person) : void startDirect(person.id))}
                    type="button"
                  >
                    <Avatar name={label(person)} size="size-10" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{label(person)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{person.username}</span>
                    </span>
                    {composeMode === "group" && selectedPeople.includes(person.id) ? <CheckCheck className="size-4 text-chat-accent" /> : null}
                  </button>
                ))}
              </div>
              {composeMode === "group" ? (
                <div className="flex justify-end p-3">
                  <button
                    className="rounded-full bg-chat-accent px-4 py-2 text-sm font-medium text-chat-accent-foreground disabled:opacity-50"
                    disabled={!groupName.trim()}
                    onClick={() => void startGroup()}
                    type="button"
                  >
                    Create
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className={cn("relative min-h-0 min-w-0 flex-1 flex-col", conversationId ? "flex" : "hidden lg:flex")}>
          {conversationId ? (
            <>
              <div className="flex h-[60px] shrink-0 items-center gap-1 bg-chat-header px-2">
                <Link
                  aria-label="Back to chats"
                  className="grid size-10 place-items-center rounded-full hover:bg-chat-row lg:hidden"
                  href="/admin/communications"
                >
                  <ArrowLeft className="size-5" />
                </Link>
                <button className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1 text-left hover:bg-chat-row" onClick={() => setInfoOpen(true)} type="button">
                  <Avatar name={title} size="size-10" />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium">{title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{statusLine}</span>
                  </span>
                </button>
              </div>
              <div className="chat-wallpaper min-h-0 flex-1 overflow-y-auto px-3 py-3" ref={scroller}>
                {nextCursor ? (
                  <button className="mx-auto mb-3 block rounded-lg bg-chat-header px-3 py-1 text-xs text-muted-foreground shadow-sm" onClick={() => void loadOlder()} type="button">
                    Older messages
                  </button>
                ) : null}
                <div className="flex flex-col">
                  {messages.map((message, index) => {
                    const mine = message.sender?.id === me;
                    const day = dayLabel(message.createdAt);
                    const showDay = index === 0 || dayLabel(messages[index - 1]?.createdAt ?? message.createdAt) !== day;
                    if (message.kind === "SYSTEM") {
                      return (
                        <div key={message.id}>
                          {showDay ? <p className="mx-auto my-2 w-fit rounded-lg bg-chat-header px-3 py-1 text-xs text-muted-foreground shadow-sm">{day}</p> : null}
                          <p className="mx-auto my-2 w-fit max-w-[80%] rounded-lg bg-chat-header px-3 py-1 text-center text-xs text-muted-foreground shadow-sm">{message.body}</p>
                        </div>
                      );
                    }
                    const previous = index > 0 ? messages[index - 1] : null;
                    const grouped = Boolean(previous && previous.kind !== "SYSTEM" && previous.sender?.id === message.sender?.id && !showDay);
                    return (
                      <div key={message.id}>
                        {showDay ? <p className="mx-auto my-3 w-fit rounded-lg bg-chat-header px-3 py-1 text-xs text-muted-foreground shadow-sm">{day}</p> : null}
                        <div className={cn("flex", mine ? "justify-end" : "justify-start", grouped ? "mt-0.5" : "mt-2")}>
                          <div className="w-fit max-w-[min(80%,32rem)]">
                            <article
                              className={cn(
                                "px-2.5 pt-1.5 pb-1 text-sm leading-5 shadow-[0_1px_0.5px_rgba(0,0,0,0.13)]",
                                mine ? "rounded-lg rounded-br-sm bg-chat-outgoing text-chat-outgoing-foreground" : "rounded-lg rounded-bl-sm bg-chat-incoming text-foreground",
                              )}
                            >
                              {!mine && detail?.kind !== "DIRECT" && !grouped ? (
                                <p className="mb-0.5 text-xs font-medium" style={{ color: avatarColor(label(message.sender)) }}>
                                  {label(message.sender)}
                                </p>
                              ) : null}
                              {message.replyTo ? (
                                <p className="mb-1 rounded-md border-l-4 border-chat-accent bg-black/5 px-2 py-1 text-xs">
                                  <span className="block font-medium">{label(message.replyTo.sender)}</span>
                                  <span className="line-clamp-2">{message.replyTo.body}</span>
                                </p>
                              ) : null}
                              {message.deleted ? (
                                <p className="italic">Message deleted</p>
                              ) : message.body ? (
                                <p className="whitespace-pre-wrap break-words">{message.body}</p>
                              ) : null}
                              {message.attachments.map((file) => (
                                <div key={file.id}>
                                  {file.mimeType.startsWith("image/") ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img alt={file.fileName} className="mt-1 max-h-52 rounded-md" src={`/api/communications/attachments/${file.id}`} />
                                  ) : null}
                                  <AttachmentLink
                                    fileName={file.fileName}
                                    href={`/api/communications/attachments/${file.id}`}
                                    mimeType={file.mimeType}
                                  />
                                </div>
                              ))}
                              {editing === message.id ? (
                                <form
                                  className="mt-2 flex gap-2"
                                  onSubmit={(event) => {
                                    event.preventDefault();
                                    void saveEdit(message.id);
                                  }}
                                >
                                  <input className="min-w-0 flex-1 rounded-lg bg-chat-panel px-2 py-1 text-sm text-foreground" onChange={(event) => setEditText(event.target.value)} value={editText} />
                                  <button className="text-xs font-medium" type="submit">
                                    Save
                                  </button>
                                </form>
                              ) : null}
                              <p className="mt-1 flex items-center justify-end gap-1 text-[11px] leading-none opacity-70">
                                {message.editedAt && !message.deleted ? <span>Edited</span> : null}
                                <span>{clock(message.createdAt)}</span>
                                {mine ? (
                                  <CheckCheck
                                    className={cn("size-3.5", message.readBy.length > 0 && "text-[#53bdeb]")}
                                    aria-label={message.readBy.length > 0 ? `Read by ${message.readBy.map((person) => label(person)).join(", ")}` : "Sent"}
                                  />
                                ) : null}
                              </p>
                            </article>
                            {mine && !message.deleted ? (
                              <div className="mt-0.5 flex justify-end gap-3 px-1 text-[11px] text-muted-foreground">
                                <button
                                  onClick={() => {
                                    setEditing(message.id);
                                    setEditText(message.body);
                                  }}
                                  type="button"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => {
                                    if (window.confirm("Delete this message?")) {
                                      void removeMessage(message.id);
                                    }
                                  }}
                                  type="button"
                                >
                                  Delete
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <form
                className="flex shrink-0 items-end gap-2 bg-chat-header px-3 py-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <label aria-label="Attach a file" className="mb-1 grid size-10 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-chat-row">
                  <Paperclip className="size-5" />
                  <input
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) {
                        void send(file);
                      }
                      event.target.value = "";
                    }}
                    type="file"
                  />
                </label>
                <textarea
                  className="max-h-32 min-h-10 flex-1 resize-none rounded-lg bg-chat-panel px-3 py-2.5 text-sm outline-none"
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                  placeholder="Type a message"
                  rows={1}
                  value={draft}
                />
                <button
                  aria-label="Send"
                  className="mb-1 grid size-10 place-items-center rounded-full bg-chat-accent text-chat-accent-foreground disabled:opacity-40"
                  disabled={!draft.trim()}
                  type="submit"
                >
                  <Send className="size-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="chat-wallpaper flex flex-1 flex-col items-center justify-center px-8 text-center">
              <p className="text-3xl font-light">Covara messages</p>
              <p className="mt-3 max-w-sm text-sm text-muted-foreground">Select a chat to start messaging.</p>
            </div>
          )}
          {infoOpen && detail ? (
            <aside className="absolute inset-y-0 right-0 z-20 flex w-full max-w-sm flex-col border-l border-border bg-chat-panel shadow-xl">
              <div className="flex h-[60px] items-center gap-2 bg-chat-header px-2">
                <button aria-label="Close details" className="grid size-10 place-items-center rounded-full hover:bg-chat-row" onClick={() => setInfoOpen(false)} type="button">
                  <X className="size-5" />
                </button>
                <p className="truncate font-medium">{title}</p>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                {detail.description ? <p className="mb-3 text-sm text-muted-foreground">{detail.description}</p> : null}
                {detail.kind !== "DIRECT" && detail.myRole === "ADMIN" ? (
                  <form
                    className="mb-4 flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void renameGroup();
                    }}
                  >
                    <input className="min-w-0 flex-1 rounded-lg bg-chat-header px-3 py-2 text-sm outline-none" onChange={(event) => setRename(event.target.value)} placeholder="Rename" value={rename} />
                    <button className="text-sm text-chat-accent" type="submit">
                      Save
                    </button>
                  </form>
                ) : null}
                <p className="text-xs font-semibold tracking-wide text-chat-accent uppercase">{detail.members.length} participants</p>
                <ul className="mt-3 space-y-3">
                  {detail.members.map((member) => (
                    <li className="flex items-center gap-3" key={member.id}>
                      <Avatar name={label(member)} size="size-10" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{member.id === me ? "You" : label(member)}</span>
                        <span className="block text-xs text-muted-foreground">{member.role === "ADMIN" ? "Admin" : "Member"}</span>
                      </span>
                      {detail.kind === "GROUP" && detail.myRole === "ADMIN" && member.id !== me ? (
                        <button className="text-xs text-chat-accent" onClick={() => void setMemberRole(member.id, member.role === "ADMIN" ? "MEMBER" : "ADMIN")} type="button">
                          {member.role === "ADMIN" ? "Make member" : "Make admin"}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {detail.kind === "GROUP" && detail.myRole === "ADMIN" ? (
                  <div className="mt-5">
                    <p className="text-sm font-medium">Add someone</p>
                    <input
                      className="mt-2 w-full rounded-lg bg-chat-header px-3 py-2 text-sm outline-none"
                      onChange={(event) => setPeopleQuery(event.target.value)}
                      placeholder="Search name"
                      value={peopleQuery}
                    />
                    {people
                      .filter((person) => !detail.members.some((member) => member.id === person.id))
                      .map((person) => (
                        <button className="mt-2 block text-sm text-chat-accent" key={`${person.id}-add`} onClick={() => void addMember(person.id)} type="button">
                          Add {label(person)}
                        </button>
                      ))}
                  </div>
                ) : null}
                {detail.kind === "GROUP" ? (
                  <button className="mt-6 text-sm text-destructive" onClick={() => void leaveGroup()} type="button">
                    Leave group
                  </button>
                ) : null}
              </div>
            </aside>
          ) : null}
        </section>
        </div>
      </div>
    </CommsFrame>
  );
}
