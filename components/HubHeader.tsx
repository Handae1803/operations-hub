"use client";

import Link from "next/link";
import { isSystemAdmin, roleLevelOf } from "@/lib/role-levels";
import { useRouter } from "next/navigation";
import { projectsFor } from "@/lib/permissions";
import type { HubUser } from "@/lib/types";

export function HubHeader({ user, projectId }: { user: HubUser; projectId: string }) {
  const router = useRouter();
  const admin = isSystemAdmin(user);

  async function onProject(value: string) {
    await fetch("/api/project", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: value }),
    });
    router.refresh();
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="topbar">
      <Link className="brand" href="/">
        <span className="mark">AP</span>
        <span>
          <strong>Demo Property</strong>
          <small>Management Hub</small>
        </span>
      </Link>
      <form action="#" onSubmit={(event) => event.preventDefault()}>
        <label className="sr" htmlFor="project">
          Tòa
        </label>
        <select
          id="project"
          className="pill-select"
          value={projectId}
          onChange={(event) => onProject(event.target.value)}
          aria-label="Tòa"
        >
          {projectsFor(user).map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <span className="user-pill">{user.name}</span>
        {admin ? (
          <Link className="ghost" href="/admin">
            Quản lý module
          </Link>
        ) : null}
        <button className="ghost" type="button" onClick={logout}>
          Thoát
        </button>
      </form>
    </header>
  );
}
