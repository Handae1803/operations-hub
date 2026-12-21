"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { GROUPS } from "@/lib/catalog";
import { Icon, moduleIcon } from "@/components/icons";
import { useHubQuery } from "@/components/query";
import type { HubModule } from "@/lib/types";
import { keepTabInView } from "@/lib/horizontal-tab";
import { GROUP_ICON } from "@/lib/navigation";
import { matchesModuleSearch, moduleSearchAliases, normalizeSearch as norm } from "@/lib/module-search";

type RecentItem={id:string;href:string;label:string};
function recentHref(id:string,href:unknown){
  const fallback=`/m/${encodeURIComponent(id)}`;
  if(typeof href!=="string"||href.length>300||href.includes("\\")||href.includes("\n")||href.includes("\r")) return fallback;
  try{
    const url=new URL(href,"http://hub.local");
    if(url.origin!=="http://hub.local"||url.pathname!==`/m/${id}`) return fallback;
    const params=new URLSearchParams();
    const tab=url.searchParams.get("tab")||"";
    const fee=url.searchParams.get("fee")||"";
    const task=url.searchParams.get("task")||"";
    const person=url.searchParams.get("person")||"";
    const date=url.searchParams.get("date")||"";
    const board=url.searchParams.get("board")||"";
    const status=url.searchParams.get("status")||"";
    const priority=url.searchParams.get("priority")||"";
    const attention=url.searchParams.get("attention")||"";
    const category=url.searchParams.get("category")||"";
    const q=url.searchParams.get("q")||"";
    const month=url.searchParams.get("month")||"";
    const incidentId=url.searchParams.get("id")||"";
    if(/^tab-[a-z0-9-]{1,40}$/.test(tab)) params.set("tab",tab);
    if(/^\d{4}-\d{2}$/.test(fee)) params.set("fee",fee);
    if(/^[A-Za-z0-9_.:-]{1,80}$/.test(task)) params.set("task",task);
    if(/^[A-Za-z0-9_.:-]{1,80}$/.test(person)) params.set("person",person);
    if(/^\d{4}-\d{2}-\d{2}$/.test(date)) params.set("date",date);
    if(["all","mine","open","late","done"].includes(board) && id==="tasks") params.set("board",board);
    if(["all","draft","pending","changes_requested","approved"].includes(status) && id==="incidents" || ["all","open","new","doing","done"].includes(status) && id==="cs-admin") params.set("status",status);
    if(["cao","thuong"].includes(priority) && id==="cs-admin") params.set("priority",priority);
    if((["waiting","overdue"].includes(attention) && id==="cs-admin") || (attention==="capa-overdue" && id==="incidents")) params.set("attention",attention);
    if(["Kỹ thuật","Vệ sinh","An ninh","Tài chính","Khác"].includes(category) && id==="cs-admin") params.set("category",category);
    if(q.length <= (id === "incidents" ? 100 : 160) && (id==="incidents" || id==="cs-admin") && q.trim()) params.set("q",q.trim());
    if(/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && id==="bmb") params.set("month",month);
    if(/^[0-9a-f-]{36}$/i.test(incidentId) && id==="incidents") params.set("id",incidentId);
    const search=params.toString();
    return search?`${url.pathname}?${search}`:url.pathname;
  }catch{return fallback;}
}
function readRecent(raw:unknown):RecentItem[]{
  if(!Array.isArray(raw)) return [];
  return raw.flatMap(item=>{
    if(typeof item==="string") return [{id:item,href:`/m/${encodeURIComponent(item)}`,label:""}];
    if(item&&typeof item==="object"&&typeof (item as RecentItem).id==="string"){
      const row=item as RecentItem;
      return [{id:row.id,href:recentHref(row.id,row.href),label:typeof row.label==="string"?row.label:""}];
    }
    return [];
  }).slice(0,4);
}
function DirectoryTabs({group,groups,count,onSelect}:{group:string;groups:typeof GROUPS;count:number;onSelect:(id:string)=>void}) {
  const tabs=useRef<HTMLDivElement>(null);
  const [overflow,setOverflow]=useState(false);
  const [atEnd,setAtEnd]=useState(false);
  useEffect(()=>{
    const node=tabs.current;
    if(!node) return;
    const update=()=>{
      const remaining=node.scrollWidth-node.clientWidth;
      setOverflow(remaining>4);
      setAtEnd(remaining>4&&node.scrollLeft>=remaining-4);
    };
    node.addEventListener("scroll",update,{passive:true});
    window.addEventListener("resize",update);
    update();
    return ()=>{node.removeEventListener("scroll",update);window.removeEventListener("resize",update);};
  },[groups.length]);
  useEffect(()=>{const node=tabs.current;const selected=node?.querySelector<HTMLElement>('[aria-pressed="true"]');if(node&&selected) keepTabInView(node,selected);},[group]);
  function moveTab(event:React.KeyboardEvent<HTMLDivElement>){
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
    const buttons=Array.from(tabs.current?.querySelectorAll<HTMLButtonElement>("button")||[]);
    const index=buttons.indexOf(event.target as HTMLButtonElement);
    if(index<0||!buttons.length) return;
    event.preventDefault();
    const next=event.key==="Home"?0:event.key==="End"?buttons.length-1:(index+(event.key==="ArrowRight"?1:-1)+buttons.length)%buttons.length;
    buttons[next].focus();buttons[next].click();
  }
  return <div className={`directory-tabs-shell${overflow?" has-overflow":""}`}><div ref={tabs} className="directory-tabs" aria-label="Nhóm phân hệ" onKeyDown={moveTab}><button type="button" className={group==="all"?"on":""} aria-pressed={group==="all"} onClick={()=>onSelect("all")}>Tất cả<span>{count}</span></button>{groups.map(item=><button type="button" key={item.id} className={group===item.id?"on":""} aria-pressed={group===item.id} onClick={()=>onSelect(item.id)}>{item.title}</button>)}</div>{overflow?<button type="button" className={`directory-tabs-scroll${atEnd?" is-back":""}`} aria-label={atEnd?"Về nhóm đầu":"Xem thêm nhóm phân hệ"} onClick={()=>tabs.current?.scrollTo({left:atEnd?0:tabs.current.scrollLeft+220,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"})}><Icon name="arrow" size={17}/></button>:null}</div>;
}
export function ModuleGrid({modules,allowedIds,userId,projectId,home=false,projectName,insights,userName,initialGroup}:{modules:HubModule[];allowedIds:string[];projectId:string;userName:string;userId:string;home?:boolean;projectName:string;insights?:React.ReactNode;initialGroup?:string}) {
  const {query,setQuery}=useHubQuery();
  const [group,setGroup]=useState(()=>initialGroup&&GROUPS.some(item=>item.id===initialGroup)?initialGroup:"all");
  const [pins,setPins]=useState<string[]>([]);
  const [recent,setRecent]=useState<RecentItem[]>([]);
  const [ready,setReady]=useState("");
  const [notice,setNotice]=useState("");
  const [removedPin, setRemovedPin] = useState<{ id: string; index: number } | null>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const updateConnection = () => setOffline(!navigator.onLine);
    updateConnection();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, []);
  const key=`ap-workspace-${userId}`;
  useEffect(()=>{
    try { const saved=JSON.parse(localStorage.getItem(key)||"{}"); setPins(Array.isArray(saved.pins)?saved.pins.filter((id:unknown)=>typeof id==="string").slice(0,5):[]); setRecent(readRecent(saved.recent)); } catch {}
    setReady(key);
  },[key]);
  useEffect(()=>{if(ready===key) try{localStorage.setItem(key,JSON.stringify({pins,recent}));}catch{}},[key,pins,recent,ready]);
  const permitted=useMemo(()=>modules.filter(item=>allowedIds.includes(item.id)&&item.status!=="hidden").sort((a,b)=>GROUPS.findIndex(group=>group.id===a.group)-GROUPS.findIndex(group=>group.id===b.group)||a.sortOrder-b.sortOrder),[modules,allowedIds]);
  const openModules=permitted.filter(item=>item.status==="open");
  const searchTerm = norm(query);
  const aliases: Record<string, string> = {
    "patrol-field": "quét QR quét điểm",
    "cs-admin": "CSKH",
    "cs-resident": "CSKH",
    bmb: "báo cáo vận hành",
  };
  const visible = permitted.filter(item => {
    if (!searchTerm) return group === "all" || item.group === group;
    const category = GROUPS.find(entry => entry.id === item.group)?.title ?? "";
    return matchesModuleSearch(query, [item.name, aliases[item.id], item.subtitle, category, moduleSearchAliases(item.id)]);
  }).sort((a,b) => Number(norm(b.name).includes(searchTerm)) - Number(norm(a.name).includes(searchTerm)));
  const searchInput = useRef<HTMLInputElement>(null);
  const activeGroups=GROUPS.filter(item=>permitted.some(module=>module.group===item.id));
  const [restoreScroll, setRestoreScroll] = useState<number | null>(null);
  useEffect(() => {
    const saved = window.history.state?.hubDirectory;
    if (saved?.projectId !== projectId || saved?.userId !== userId) return;
    if (typeof saved.query === "string") setQuery(saved.query);
    if (saved.group === "all" || GROUPS.some(category => category.id === saved.group)) setGroup(saved.group);
    if (typeof saved.scrollTop === "number") setRestoreScroll(saved.scrollTop);
  }, [projectId, userId, setQuery]);
  useEffect(() => {
    if (restoreScroll === null) return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: restoreScroll, behavior: "instant" });
      setRestoreScroll(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [restoreScroll]);

  const pinned = pins.flatMap(id => openModules.filter(item => item.id === id));
  const [editingPins, setEditingPins] = useState(false);
  const [expandedPins, setExpandedPins] = useState(false);
  const displayedPins = editingPins || expandedPins ? pinned : pinned.slice(0, 4);
  function movePin(id: string, neighbor: string) {
    setPins(current => current.map(value => value === id ? neighbor : value === neighbor ? id : value));
  }
  const recentModules=recent.filter(item => !home || !pinned.slice(0,4).some(pin => pin.id === item.id)).flatMap(item=>{const module=permitted.find(entry=>entry.id===item.id&&entry.status==="open"); return module?[{...item,name:item.label||module.name}]:[];});
  function visit(id:string){
    window.history.replaceState({
      ...window.history.state,
      hubDirectory: { projectId, userId, group, query, scrollTop: window.scrollY },
    }, "");
    const current=recent.find(item=>item.id===id);const kept=current&&(current.label||current.href.includes("?"))?current:{id,href:`/m/${encodeURIComponent(id)}`,label:""};const next=[kept,...recent.filter(value=>value.id!==id)].slice(0,4);setRecent(next);try{localStorage.setItem(key,JSON.stringify({pins,recent:next}));}catch{}}
  function pin(id: string) {
    const index = pins.indexOf(id);
    const name = openModules.find(item => item.id === id)?.name ?? "phân hệ";
    setRemovedPin(null);
    if (index < 0 && pins.length >= 5) {
      setNotice("Bạn có thể ghim tối đa 5 phân hệ. Bỏ ghim một mục để thêm mục mới.");
      return;
    }
    if (index >= 0) setRemovedPin({ id, index });
    setPins(current => index < 0 ? [...current, id] : current.filter(value => value !== id));
    setNotice(index < 0 ? `Đã ghim ${name}.` : `Đã bỏ ghim ${name}.`);
  }
  function undoPin() {
    if (!removedPin || pins.length >= 5 || pins.includes(removedPin.id)) return;
    const { id, index } = removedPin;
    setPins(current => [...current.slice(0, index), id, ...current.slice(index)]);
    setRemovedPin(null);
    setNotice("Đã khôi phục mục ghim.");
  }
  return <div className="dash hub-directory-page"><header className="overview-heading"><div>{home ? <><p className="overview-eyebrow">{new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",weekday:"long",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date())} · {projectName}</p><h1>Xin chào, {userName}</h1><p className="overview-description">Chọn ứng dụng để bắt đầu làm việc. Dự án đang xem hiện ở thanh trên cùng; đổi dự án ở đó khi cần.</p></> : <><p className="overview-eyebrow">{projectName}</p><h1>Danh mục phân hệ</h1><p className="overview-description">Các phân hệ bạn được cấp, xếp theo nhóm nghiệp vụ. Mỗi phân hệ gồm các chức năng liệt kê bên dưới.</p></>}</div></header>
    <div role="status" aria-live="polite">{offline ? <div className="connection-warning">Thiết bị đang mất kết nối mạng. Kiểm tra kết nối trước khi mở phân hệ hoặc gửi dữ liệu.</div> : null}</div>
    {home && !searchTerm ? insights : null}
    {!home && <div className="hub-primary-search"><label className="sr-only" htmlFor="hub-function-search">Tìm chức năng</label><div className="directory-search"><Icon name="search" size={18}/><input id="hub-function-search" ref={searchInput} type="search" aria-label="Tìm phân hệ trong dự án" placeholder="Tìm công nợ, tuần tra, báo cáo…" value={query} onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==="Escape") setQuery("");}}/>{query?<button type="button" className="icon-button" aria-label="Xóa tìm kiếm" onClick={()=>{setQuery("");searchInput.current?.focus();}}><Icon name="close" size={15}/></button>:null}</div></div>}
    {home && !searchTerm && pinned.length > 0 && <section className="quick-access" aria-label="Phân hệ đã ghim">
      <div className="section-heading"><h2>Đã ghim</h2>
        {pinned.length > 1 && <button className="text-button" aria-pressed={editingPins} onClick={() => setEditingPins(!editingPins)}>{editingPins ? "Xong" : "Sắp xếp"}</button>}
      </div>
      <div className="quick-links">{displayedPins.map((item, index) => <div key={item.id} className="pin-order-item">
        <Link prefetch={false} href={`/m/${item.id}`} onClick={() => visit(item.id)}><Icon name={moduleIcon(item.id)} size={18}/>{item.name}<Icon name="arrow" size={15}/></Link>
        {editingPins && <div className="pin-order-controls">
          <button className="text-button" disabled={index === 0} aria-label={`Đưa ${item.name} lên`} onClick={() => movePin(item.id, pinned[index - 1].id)}>Đưa lên</button>
          <button className="text-button" disabled={index === pinned.length - 1} aria-label={`Đưa ${item.name} xuống`} onClick={() => movePin(item.id, pinned[index + 1].id)}>Đưa xuống</button>
        </div>}
      </div>)}</div>
      {pinned.length > 4 && !editingPins && <button className="text-button" aria-expanded={expandedPins} onClick={() => setExpandedPins(!expandedPins)}>{expandedPins ? "Thu gọn" : "Xem thêm 1 phân hệ"}</button>}
    </section>}
    {home && <section className="home-domains" aria-labelledby="home-domains-title">
      <div className="section-heading"><h2 id="home-domains-title">Phân hệ theo nhóm</h2><Link prefetch={false} className="text-button" href="/modules">Xem danh mục đầy đủ</Link></div>
      <div className="home-domain-grid">{activeGroups.map(category=>{const entries=openModules.filter(item=>item.group===category.id); if(!entries.length) return null; return <article className="home-domain" key={category.id}>
        <header><span className="home-domain-icon" aria-hidden="true"><Icon name={GROUP_ICON[category.id]} size={18}/></span><div><h3>{category.title}</h3><p>{category.subtitle}</p></div></header>
        <ul>{entries.map(item=><li key={item.id}><Link prefetch={false} href={`/m/${item.id}`} onClick={()=>visit(item.id)}><Icon name={moduleIcon(item.id)} size={16}/><span><b>{item.name}{item.experimental ? <em>Thử nghiệm</em> : null}</b><small>{item.subtitle}</small></span><Icon name="arrow" size={14}/></Link></li>)}</ul>
      </article>;})}</div>
    </section>}
    {!home && <section className="module-directory" aria-labelledby="directory-title"><div className="directory-heading"><div><h2 id="directory-title" className="sr-only">Tất cả phân hệ</h2></div></div>
      {!searchTerm && <DirectoryTabs group={group} groups={activeGroups} count={openModules.length} onSelect={setGroup}/>}
      {!searchTerm && <label className="hub-group-select">Nhóm chức năng
        <select value={group} onChange={event => setGroup(event.target.value)}>
          <option value="all">Tất cả nhóm</option>
          {activeGroups.map(category => <option key={category.id} value={category.id}>{category.title}</option>)}
        </select>
      </label>}
      {(query.trim() || group !== "all") && <div className="directory-summary">
        <span role="status">{visible.length} chức năng phù hợp</span>
        {visible.length > 0 && <button className="text-button" onClick={() => {setQuery("");setGroup("all");}}>Xóa bộ lọc</button>}
      </div>}
      <div role="status" aria-live="polite">{notice ? <div className="workspace-notice"><span>{notice}</span>{removedPin && <button type="button" className="text-button" onClick={undoPin}>Hoàn tác</button>}<button type="button" className="icon-button" aria-label="Đóng thông báo" onClick={() => { setNotice(""); setRemovedPin(null); }}><Icon name="close" size={16}/></button></div> : null}</div>
      {!visible.length?<div className="empty-state"><Icon name="search" size={24}/><h3>{permitted.length ? "Không tìm thấy phân hệ" : "Chưa có phân hệ được cấp"}</h3><p>{permitted.length ? "Thử từ khóa khác hoặc xem tất cả nhóm." : "Liên hệ quản trị để được cấp quyền cho dự án này."}</p>{permitted.length > 0 && <button className="secondary" onClick={()=>{setQuery("");setGroup("all");searchInput.current?.focus();}}>Xóa bộ lọc</button>}</div>:null}
      {(searchTerm ? [{id:"results", title:"Kết quả tìm kiếm"}] : activeGroups).map(category => {
        const entries = category.id === "results" ? visible : visible.filter(item => item.group === category.id);
        if (!entries.length) return null;
        return <section className="hub-directory-group" key={category.id}>
          {category.id==="results" ? <h3>{category.title}</h3> : <header className="directory-group-head"><span className="home-domain-icon" aria-hidden="true"><Icon name={GROUP_ICON[category.id as keyof typeof GROUP_ICON]} size={18}/></span><div><h3>{category.title}</h3><p>{GROUPS.find(entry=>entry.id===category.id)?.subtitle}</p></div></header>}
          <div className="directory-grid">{entries.map(item=><article className={`module-row${item.status==="soon"?" is-soon":""}`} key={item.id}><span className="module-symbol"><Icon name={moduleIcon(item.id)} size={22}/></span>{item.status==="open"?<Link prefetch={false} className="module-row-link" href={`/m/${item.id}`} onClick={()=>visit(item.id)}><span className="module-title-row"><h4>{item.name}</h4><span className="module-open"><Icon name="arrow" size={16}/></span></span>{item.experimental && <span className="module-experimental">Thử nghiệm</span>}<p>{item.subtitle}</p>{item.areas.length ? <ul className="module-areas" aria-label={`Chức năng của ${item.name}`}>{item.areas.map(area=><li key={area.id} title={area.body}>{area.title}</li>)}</ul> : null}</Link>:<div className="module-row-link"><span className="module-title-row"><h4>{item.name}</h4></span><p>Sắp ra mắt</p></div>}{item.status==="open"?<button type="button" className={`pin-button${pins.includes(item.id)?" is-pinned":""}`} aria-label={`${pins.includes(item.id)?"Bỏ ghim":"Ghim"} ${item.name}`} aria-pressed={pins.includes(item.id)} title={pins.includes(item.id)?"Bỏ ghim":"Ghim vào truy cập nhanh"} onClick={()=>pin(item.id)}><Icon name="pin" size={15}/></button>:null}</article>)}</div>
        </section>;
      })}
    </section>}
    {!searchTerm && recentModules.length?<section className="recent-section"><div className="section-heading"><h2>Mở gần đây</h2><button className="text-button" onClick={()=>setRecent([])}>Xóa lịch sử trên máy</button></div><div className="recent-links">{recentModules.slice(0,3).map(item=><Link prefetch={false} key={item.id+item.href} href={item.href}><Icon name="clock" size={15}/>{item.name}</Link>)}</div></section>:null}
  </div>;
}
