"use client";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { PAGE_GUIDES } from "@/lib/page-guides";
import { PAGE_TOURS, orderToursForScreen, startTour, tourAvailable, type TourEntry } from "@/lib/tour";
import { useLang } from "@/components/Language";
import { translate } from "@/lib/i18n";
import "@/app/tour-help.css";

export function PageHelp() {
  const titleId=useId();
  const [query,setQuery]=useState("");
  const [busy,setBusy]=useState("");
  const [tourError,setTourError]=useState("");
  const [order,setOrder]=useState<string[]>([]);
  const [helpOpen,setHelpOpen]=useState(false);
  const pathname=usePathname();
  const { lang }=useLang();
  const tr=(text:string,vars?:Record<string,string|number>)=>translate(lang,text,vars);
  const dialog=useRef<HTMLDialogElement>(null);
  const button=useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    function onPointer(event: PointerEvent) {
      if (!node?.open) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (node.contains(target) || button.current?.contains(target)) return;
      node.close();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || !node?.open) return;
      event.preventDefault();
      node.close();
      button.current?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [pathname]);
  const guide=PAGE_GUIDES[pathname];
  const pageTours=PAGE_TOURS[pathname]??[];
  const tours=order.length?order.map(id=>pageTours.find(entry=>entry.id===id)).filter((entry):entry is TourEntry=>!!entry):pageTours;
  if(!guide&&!tours.length)return null;
  const title=guide?.title??tours[0].title;
  const normalized=query.toLocaleLowerCase("vi").normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/đ/g,"d").trim();
  const sections=(guide?.sections??[]).filter(section=>normalized.split(/\s+/).every(word=>[section.title,...section.steps].join(" ").toLocaleLowerCase("vi").normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/đ/g,"d").includes(word)));
  async function run(entry:TourEntry){
    if(busy)return;
    setBusy(entry.id);setTourError("");
    try{await startTour(entry,{beforeStart:()=>dialog.current?.close()});}
    catch{if(!dialog.current?.open)dialog.current?.show();setTourError(entry.file==="hub"?"Chưa mở được hướng dẫn từng bước. Kiểm tra kết nối rồi thử lại.":"Phân hệ chưa tải xong. Đợi vài giây rồi thử lại.");}
    finally{setBusy("");}
  }
  function openHelp(){
    const node=dialog.current;
    if(!node)return;
    if(node.open){node.close();button.current?.focus();return;}
    setQuery("");setTourError("");setOrder(["",...orderToursForScreen(pageTours.filter(tourAvailable)).map(entry=>entry.id)]);
    node.show();
  }
  return <div className="page-help">
    <button ref={button} type="button" className="page-help-button" data-tour="page-help" aria-haspopup="dialog" aria-expanded={helpOpen} aria-label={"Hướng dẫn "+title} title="Hướng dẫn trang này" onClick={openHelp}>?</button>
    <dialog ref={dialog} className="page-help-dialog" aria-labelledby={titleId} onToggle={event=>setHelpOpen(event.currentTarget.open)}>
      <header><h2 id={titleId}>Hướng dẫn {title}</h2><button type="button" aria-label="Đóng hướng dẫn" onClick={()=>dialog.current?.close()}>×</button></header>
      <div className="page-help-content">
        {tours.length ? <section className="page-help-tour" data-no-translate>
          <button type="button" className="page-help-tour-start" aria-busy={busy===tours[0].id} disabled={!!busy} onClick={()=>void run(tours[0])}>
            <span className="page-help-tour-icon" aria-hidden="true">▶</span>
            <span className="page-help-tour-copy">
              <span>{tr(tours[0].title)}</span>
              <small>{busy===tours[0].id?tr("Đang mở…"):tr("Xem hướng dẫn từng bước ({n} bước)",{n:tours[0].steps})}</small>
            </span>
          </button>
          <p className="page-help-tour-note">{tr("Làm nổi bật từng nút trên trang. ← → chuyển bước, Esc thoát.")}</p>
          {tours.length>1 ? <div className="page-help-tour-more"><h3>{tr("Hướng dẫn khác trên trang này")}</h3>{tours.slice(1).map(entry=><button type="button" key={entry.id} className="page-help-tour-alt" disabled={!!busy} onClick={()=>void run(entry)}><span>{tr(entry.title)}</span><small>{busy===entry.id?tr("Đang mở…"):tr("{n} bước",{n:entry.steps})}</small></button>)}</div> : null}
          {tourError ? <p className="page-help-tour-error" role="alert">{tr(tourError)}</p> : null}
        </section> : null}
        {guide ? <details className="page-help-guide" open={!tours.length || undefined}>
          <summary><span data-no-translate>{tr("Đọc hướng dẫn chi tiết")}</span></summary>
          <label className="page-help-search">Tìm trong hướng dẫn<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Ví dụ: gửi tệp, hoàn thành, phân quyền"/></label>
          {!sections.length && <p role="status">Không tìm thấy mục phù hợp. Thử từ khóa khác hoặc xóa tìm kiếm.</p>}
          {sections.length > 2 && <nav className="page-help-index" aria-label="Mục hướng dẫn">{sections.map((section,index)=><a key={section.title} href={`#${titleId}-section-${index}`} onClick={event=>{event.preventDefault();document.getElementById(`${titleId}-section-${index}`)?.scrollIntoView({block:"start",behavior:"instant"});}}>{section.title}</a>)}</nav>}
          {sections.map((section,index)=><section id={`${titleId}-section-${index}`} key={section.title}><h3>{section.title}</h3><ol>{section.steps.map(step=><li key={step}>{step}</li>)}</ol></section>)}
        </details> : null}
      </div>
    </dialog>
  </div>;
}
