"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { GROUPS } from "@/lib/catalog";
import type { Audience, HubModule, ModuleGroupId, ModuleStatus } from "@/lib/types";

const AUDIENCES: { id: Audience; label: string }[] = [
  { id: "staff", label: "Nhân viên" },
  { id: "guard", label: "Hiện trường" },
  { id: "finance", label: "Tài chính" },
  { id: "resident", label: "Cư dân" },
];

const STATUSES: { id: ModuleStatus; label: string }[] = [
  { id: "open", label: "Đang mở" },
  { id: "soon", label: "Sắp có" },
  { id: "hidden", label: "Ẩn" },
];

export function AdminModules({ modules }: { modules: HubModule[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({
    name: "",
    subtitle: "",
    group: "internal" as ModuleGroupId,
    audience: "staff" as Audience,
    status: "open" as ModuleStatus,
  });

  async function save(body: Record<string, string>) {
    setError("");
    const response = await fetch("/api/modules", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error || "Không lưu được");
      return;
    }
    router.refresh();
  }

  async function remove(id: string) {
    setError("");
    const response = await fetch("/api/modules", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (!response.ok) {
      setError("Không xóa được");
      return;
    }
    router.refresh();
  }

  return (
    <>
      <section className="composer">
        <h2>Thêm phân hệ</h2>
        <form
          className="composer-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void save(draft);
            setDraft({ ...draft, name: "", subtitle: "" });
          }}
        >
          <label className="labeled">
            <span>Tên</span>
            <input
              aria-label="Tên phân hệ"
              placeholder="Tên phân hệ mới"
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              required
            />
          </label>
          <label className="labeled">
            <span>Mô tả ngắn</span>
            <input
              aria-label="Mô tả ngắn"
              placeholder="Mô tả ngắn"
              value={draft.subtitle}
              onChange={(event) => setDraft({ ...draft, subtitle: event.target.value })}
            />
          </label>
          <label className="labeled">
            <span>Nhóm</span>
            <select
              aria-label="Nhóm"
              value={draft.group}
              onChange={(event) => setDraft({ ...draft, group: event.target.value as ModuleGroupId })}
            >
              {GROUPS.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.title}
                </option>
              ))}
            </select>
          </label>
          <label className="labeled">
            <span>Ai được thấy</span>
            <select
              aria-label="Ai được thấy"
              value={draft.audience}
              onChange={(event) => setDraft({ ...draft, audience: event.target.value as Audience })}
            >
              {AUDIENCES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="labeled">
            <span>Trạng thái</span>
            <select
              aria-label="Trạng thái"
              value={draft.status}
              onChange={(event) => setDraft({ ...draft, status: event.target.value as ModuleStatus })}
            >
              {STATUSES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <button className="primary" type="submit">
            Thêm
          </button>
        </form>
        {error ? <p className="error">{error}</p> : null}
      </section>
      <h2 className="section-label">Phân hệ trong Hub</h2>
      <div className="editor-board">
        {modules.map((item) => (
          <ModuleEditor key={item.id} item={item} onSave={save} onRemove={remove} />
        ))}
      </div>
    </>
  );
}

function ModuleEditor({
  item,
  onSave,
  onRemove,
}: {
  item: HubModule;
  onSave: (body: Record<string, string>) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [row, setRow] = useState({
    name: item.name,
    subtitle: item.subtitle,
    group: item.group,
    audience: item.audience,
    status: item.status,
  });

  return (
    <article className={`editor-card tone-${item.group}`}>
      <div className="editor-top">
        <div className="icon">{item.monogram}</div>
        <div>
          <strong>{item.name}</strong>
          <span>{item.builtin ? "Phân hệ có sẵn" : "Phân hệ tự thêm"}</span>
        </div>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void onSave({ id: item.id, ...row });
        }}
      >
        <div className="editor-fields">
          <label className="labeled">
            <span>Tên</span>
            <input aria-label={`Tên ${item.name}`} value={row.name} onChange={(event) => setRow({ ...row, name: event.target.value })} />
          </label>
          <label className="labeled">
            <span>Mô tả</span>
            <input aria-label={`Mô tả ${item.name}`} value={row.subtitle} onChange={(event) => setRow({ ...row, subtitle: event.target.value })} />
          </label>
          <label className="labeled">
            <span>Nhóm</span>
            <select aria-label={`Nhóm ${item.name}`} value={row.group} onChange={(event) => setRow({ ...row, group: event.target.value as ModuleGroupId })}>
              {GROUPS.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.title}
                </option>
              ))}
            </select>
          </label>
          <label className="labeled">
            <span>Ai được thấy</span>
            <select aria-label={`Quyền ${item.name}`} value={row.audience} onChange={(event) => setRow({ ...row, audience: event.target.value as Audience })}>
              {AUDIENCES.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <label className="labeled">
            <span>Trạng thái</span>
            <select aria-label={`Trạng thái ${item.name}`} value={row.status} onChange={(event) => setRow({ ...row, status: event.target.value as ModuleStatus })}>
              {STATUSES.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="editor-actions">
          <button className="primary" type="submit">
            Lưu
          </button>
          {item.builtin ? null : (
            <button className="danger" type="button" onClick={() => void onRemove(item.id)}>
              Xóa
            </button>
          )}
        </div>
      </form>
    </article>
  );
}
