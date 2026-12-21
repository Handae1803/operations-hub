"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon, moduleIcon } from "@/components/icons";
import type { HubModule, ModuleGroupId } from "@/lib/types";

const COLOR: Record<ModuleGroupId, string> = {
  report: "var(--pri)",
  patrol: "var(--pri)",
  cs: "var(--pri)",
  finance: "var(--pri)",
  internal: "var(--pri)",
};

export function ModuleWorkspace({
  moduleItem,
  projectName,
}: {
  moduleItem: HubModule;
  projectName: string;
}) {
  const [areaId, setAreaId] = useState(moduleItem.areas[0]?.id ?? "");
  const color = COLOR[moduleItem.group];

  return (
    <div className="modpage">
      <Link className="back" href="/">
        ← Tất cả module
      </Link>
      <header className="sum" >
        <div>
          <small>{projectName}</small>
          <b>{moduleItem.name}</b>
          <span>{moduleItem.subtitle}</span>
        </div>
        <span className="sum-ic">
          <Icon name={moduleIcon(moduleItem.id)} size={28} />
        </span>
      </header>
      <div className="list">
        {moduleItem.areas.map((area) => {
          const on = area.id === areaId;
          return (
            <button key={area.id} type="button" className={on ? "it on" : "it"} onClick={() => setAreaId(area.id)}>
              <span className="tag" style={{ background: color }} />
              <span className="t">
                <b>{area.title}</b>
                <small>{on ? area.body : "Xem nội dung mục này"}</small>
              </span>
            </button>
          );
        })}
      </div>
      <p className="note">
        Số liệu của module này vẫn nằm ở bản Apps Script cho đến khi được cắt sang Hub. Hub giữ cửa vào, quyền xem và tòa đang chọn.
      </p>
      {moduleItem.legacyUrl ? (
        <a className="legacy-btn" href={moduleItem.legacyUrl} target="_blank" rel="noreferrer">
          Mở bản Apps Script đang chạy
        </a>
      ) : null}
    </div>
  );
}
