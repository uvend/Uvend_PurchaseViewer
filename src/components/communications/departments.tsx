"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CommsFrame } from "@/components/communications/comms-frame";

type Department = {
  id: string;
  name: string;
  description: string | null;
  memberCount: number;
  myRole: "MEMBER" | "MANAGER" | null;
  channels: { id: string; name: string | null }[];
};

type Person = { id: string; name: string | null; username: string | null };

type Membership = {
  userId: string;
  role: "MEMBER" | "MANAGER";
  user: Person;
};

export function Departments() {
  const [role, setRole] = useState("");
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [name, setName] = useState("");
  const [channelName, setChannelName] = useState("");
  const [peopleQuery, setPeopleQuery] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [members, setMembers] = useState<Membership[]>([]);
  const [channels, setChannels] = useState<{ id: string; name: string | null }[]>([]);
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/communications/departments");
    if (!response.ok) {
      return;
    }
    const data = (await response.json()) as { departments: Department[] };
    setDepartments(data.departments);
  }

  useEffect(() => {
    void fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { user?: { role?: string } } | null) => setRole(data?.user?.role ?? ""));
    void load();
  }, []);

  useEffect(() => {
    if (!selected) {
      setMembers([]);
      setChannels([]);
      return;
    }
    void fetch(`/api/communications/departments/${selected}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { department?: { memberships?: Membership[]; channels?: { id: string; name: string | null }[] } } | null) => {
        setMembers(data?.department?.memberships ?? []);
        setChannels(data?.department?.channels ?? []);
      });
  }, [selected]);

  useEffect(() => {
    if (!peopleQuery.trim()) {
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

  const current = departments.find((department) => department.id === selected);
  const canManage = role === "ADMIN" || current?.myRole === "MANAGER";

  async function createDepartment() {
    setError("");
    const response = await fetch("/api/communications/departments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error || "Could not create the department.");
      return;
    }
    setName("");
    await load();
  }

  async function addMember(userId: string, memberRole: "MEMBER" | "MANAGER") {
    await fetch(`/api/communications/departments/${selected}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userIds: [userId], role: memberRole }),
    });
    setSelected((value) => value);
    const response = await fetch(`/api/communications/departments/${selected}`);
    const data = (await response.json()) as { department?: { memberships?: Membership[] } };
    setMembers(data.department?.memberships ?? []);
    await load();
  }

  async function removeMember(userId: string) {
    await fetch(`/api/communications/departments/${selected}/members/${userId}`, { method: "DELETE" });
    setMembers((currentMembers) => currentMembers.filter((member) => member.userId !== userId));
    await load();
  }

  async function createChannel() {
    const response = await fetch(`/api/communications/departments/${selected}/channels`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: channelName }),
    });
    const data = (await response.json()) as { channel?: { id: string }; error?: string };
    if (!response.ok) {
      setError(data.error || "Could not create the channel.");
      return;
    }
    setChannelName("");
    if (data.channel) {
      window.location.href = `/admin/communications/c/${data.channel.id}`;
    }
  }

  return (
    <CommsFrame subtitle="Membership and channels" title="Departments">
      {role === "ADMIN" ? (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void createDepartment();
          }}
        >
          <input className="min-w-0 flex-1 rounded-xl border border-border bg-card px-3 py-2 text-sm" onChange={(event) => setName(event.target.value)} placeholder="New department" value={name} />
          <button className="rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" type="submit">
            Create
          </button>
        </form>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-[240px_minmax(0,1fr)]">
        <div className="space-y-2">
          {departments.map((department) => (
            <button
              className="block w-full rounded-2xl border border-border bg-card p-3 text-left"
              key={department.id}
              onClick={() => setSelected(department.id)}
              type="button"
            >
              <span className="block text-sm font-semibold">{department.name}</span>
              <span className="text-xs text-muted-foreground">
                {department.memberCount} people{department.myRole ? ` · ${department.myRole === "MANAGER" ? "Manager" : "Member"}` : ""}
              </span>
            </button>
          ))}
        </div>
        {current ? (
          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="font-semibold">{current.name}</h2>
            <div className="mt-3 space-y-2">
              {channels.map((channel) => (
                <Link className="block text-sm text-primary" href={`/admin/communications/c/${channel.id}`} key={channel.id}>
                  {channel.name || "Channel"}
                </Link>
              ))}
              {members.map((member) => (
                <div className="flex items-center justify-between text-sm" key={member.userId}>
                  <span>
                    {member.user.name || member.user.username} · {member.role === "MANAGER" ? "Manager" : "Member"}
                  </span>
                  {canManage ? (
                    <button className="text-xs text-primary" onClick={() => void removeMember(member.userId)} type="button">
                      Remove
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
            {canManage ? (
              <div className="mt-4 space-y-2">
                <input className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" onChange={(event) => setPeopleQuery(event.target.value)} placeholder="Find an employee" value={peopleQuery} />
                {people.map((person) => (
                  <div className="flex gap-2 text-sm" key={person.id}>
                    <span className="flex-1">{person.name || person.username}</span>
                    <button onClick={() => void addMember(person.id, "MEMBER")} type="button">
                      Member
                    </button>
                    <button onClick={() => void addMember(person.id, "MANAGER")} type="button">
                      Manager
                    </button>
                  </div>
                ))}
                <form
                  className="flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void createChannel();
                  }}
                >
                  <input className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm" onChange={(event) => setChannelName(event.target.value)} placeholder="New channel" value={channelName} />
                  <button className="rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" type="submit">
                    Add channel
                  </button>
                </form>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </CommsFrame>
  );
}
