"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CommsFrame } from "@/components/communications/comms-frame";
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

export function Inbox({ conversationId }: { conversationId?: string }) {
  const router = useRouter();
  const [me, setMe] = useState("");
  const [query, setQuery] = useState("");
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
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

  const loadList = useCallback(async () => {
    const response = await fetch(`/api/communications/conversations?q=${encodeURIComponent(query)}`);
    if (!response.ok) {
      return;
    }
    const data = (await response.json()) as { conversations: ConversationSummary[] };
    setConversations(data.conversations);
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

  async function send(file?: File) {
    if (!conversationId) {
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
    const response = await fetch(`/api/communications/conversations/${conversationId}/messages?cursor=${encodeURIComponent(nextCursor)}`);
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

  const showList = !conversationId;
  const title = detail?.name || conversations.find((item) => item.id === conversationId)?.title || "Messages";

  return (
    <CommsFrame backHref={conversationId ? "/admin/communications" : undefined} subtitle="Company messages" title={conversationId ? title : "Messages"}>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[260px_minmax(0,1fr)_240px]">
        <section className={cn("flex min-h-0 flex-col gap-3", conversationId && "hidden lg:flex")}>
          <input
            className="rounded-xl border border-border bg-card px-3 py-2 text-sm"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search your conversations"
            value={query}
          />
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {conversations.map((conversation) => (
              <Link
                className={cn(
                  "block rounded-2xl border border-border bg-card p-3",
                  conversation.id === conversationId && "border-primary",
                )}
                href={`/admin/communications/c/${conversation.id}`}
                key={conversation.id}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{conversation.title}</span>
                  {conversation.unread > 0 ? (
                    <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">{conversation.unread}</span>
                  ) : null}
                </span>
                <span className="mt-1 block truncate text-xs text-muted-foreground">
                  {conversation.kind === "DEPARTMENT" ? "Department · " : conversation.kind === "GROUP" ? "Group · " : ""}
                  {conversation.preview || "No messages yet"}
                </span>
              </Link>
            ))}
          </div>
          <div className="rounded-2xl border border-border bg-card p-3">
            <p className="text-sm font-semibold">New message</p>
            <input
              className="mt-2 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
              onChange={(event) => setPeopleQuery(event.target.value)}
              placeholder="Find an employee"
              value={peopleQuery}
            />
            <div className="mt-2 space-y-1">
              {people.map((person) => (
                <button
                  className="block w-full rounded-lg px-2 py-1 text-left text-sm hover:bg-muted"
                  key={person.id}
                  onClick={() => void startDirect(person.id)}
                  type="button"
                >
                  {label(person)}
                </button>
              ))}
            </div>
            <input
              className="mt-3 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="New group name"
              value={groupName}
            />
            <button className="mt-2 rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" onClick={() => void startGroup()} type="button">
              Create group
            </button>
            <div className="mt-2 flex flex-wrap gap-1">
              {people.map((person) => (
                <button
                  className={cn("rounded-full border px-2 py-1 text-xs", selectedPeople.includes(person.id) && "border-primary text-primary")}
                  key={`${person.id}-pick`}
                  onClick={() =>
                    setSelectedPeople((current) =>
                      current.includes(person.id) ? current.filter((id) => id !== person.id) : [...current, person.id],
                    )
                  }
                  type="button"
                >
                  {label(person)}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className={cn("flex min-h-[60vh] flex-col rounded-2xl border border-border bg-card", showList && "hidden lg:flex")}>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {!conversationId ? <p className="text-sm text-muted-foreground">Choose a conversation.</p> : null}
            {nextCursor ? (
              <button className="text-xs text-primary" onClick={() => void loadOlder()} type="button">
                Older messages
              </button>
            ) : null}
            {messages.map((message) => {
              const mine = message.sender?.id === me;
              return (
                <article className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", mine ? "ml-auto bg-primary text-primary-foreground" : "bg-muted")} key={message.id}>
                  {message.kind === "SYSTEM" ? (
                    <p className="text-center text-xs text-muted-foreground">{message.body}</p>
                  ) : (
                    <>
                      <p className={cn("text-xs", mine ? "text-primary-foreground/80" : "text-muted-foreground")}>{label(message.sender)}</p>
                      {message.replyTo ? <p className="mt-1 truncate text-xs opacity-80">Reply: {message.replyTo.body}</p> : null}
                      {message.deleted ? <p className="italic">Message deleted</p> : <p className="whitespace-pre-wrap">{message.body}</p>}
                      {message.editedAt && !message.deleted ? <p className="text-[10px] opacity-70">Edited</p> : null}
                      {message.attachments.map((file) => (
                        <a className="mt-1 block underline" href={`/api/communications/attachments/${file.id}`} key={file.id}>
                          {file.fileName}
                        </a>
                      ))}
                      {detail?.kind !== "DIRECT" && message.readBy.length > 0 ? (
                        <p className="mt-1 text-[10px] opacity-70">Read by {message.readBy.map((person) => label(person)).join(", ")}</p>
                      ) : null}
                      {mine && !message.deleted && message.kind !== "SYSTEM" ? (
                        <div className="mt-1 flex gap-2 text-[11px]">
                          <button
                            onClick={() => {
                              setEditing(message.id);
                              setEditText(message.body);
                            }}
                            type="button"
                          >
                            Edit
                          </button>
                          <button onClick={() => void removeMessage(message.id)} type="button">
                            Delete
                          </button>
                        </div>
                      ) : null}
                      {editing === message.id ? (
                        <form
                          className="mt-2 flex gap-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void saveEdit(message.id);
                          }}
                        >
                          <input className="min-w-0 flex-1 rounded-lg px-2 py-1 text-foreground" onChange={(event) => setEditText(event.target.value)} value={editText} />
                          <button type="submit">Save</button>
                        </form>
                      ) : null}
                    </>
                  )}
                </article>
              );
            })}
          </div>
          {conversationId ? (
            <form
              className="flex gap-2 border-t border-border p-3"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <input
                className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm"
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Write a message"
                value={draft}
              />
              <label className="inline-flex cursor-pointer items-center rounded-xl border border-border px-3 text-sm">
                File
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
              <button className="rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" type="submit">
                Send
              </button>
            </form>
          ) : null}
        </section>

        <aside className={cn("hidden rounded-2xl border border-border bg-card p-3 lg:block", !conversationId && "lg:hidden")}>
          {detail ? (
            <>
              <p className="text-sm font-semibold">{detail.name || title}</p>
              {detail.description ? <p className="mt-1 text-xs text-muted-foreground">{detail.description}</p> : null}
              {detail.kind !== "DIRECT" && detail.myRole === "ADMIN" ? (
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void renameGroup();
                  }}
                >
                  <input className="min-w-0 flex-1 rounded-lg border border-border px-2 py-1 text-sm" onChange={(event) => setRename(event.target.value)} placeholder="Rename" value={rename} />
                  <button className="text-sm text-primary" type="submit">
                    Save
                  </button>
                </form>
              ) : null}
              <ul className="mt-3 space-y-2">
                {detail.members.map((member) => (
                  <li className="text-sm" key={member.id}>
                    {label(member)}
                    <span className="ml-1 text-xs text-muted-foreground">{member.role === "ADMIN" ? "Admin" : "Member"}</span>
                    {detail.kind === "GROUP" && detail.myRole === "ADMIN" && member.id !== me ? (
                      <button
                        className="ml-2 text-xs text-primary"
                        onClick={() => void setMemberRole(member.id, member.role === "ADMIN" ? "MEMBER" : "ADMIN")}
                        type="button"
                      >
                        {member.role === "ADMIN" ? "Make member" : "Make admin"}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {detail.kind === "GROUP" && detail.myRole === "ADMIN" ? (
                <div className="mt-3">
                  <p className="text-xs font-semibold">Add someone</p>
                  {people.map((person) => (
                    <button className="mt-1 block text-sm text-primary" key={`${person.id}-add`} onClick={() => void addMember(person.id)} type="button">
                      Add {label(person)}
                    </button>
                  ))}
                </div>
              ) : null}
              {detail.kind === "GROUP" ? (
                <button className="mt-4 text-sm text-primary" onClick={() => void leaveGroup()} type="button">
                  Leave group
                </button>
              ) : null}
            </>
          ) : null}
        </aside>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </CommsFrame>
  );
}
