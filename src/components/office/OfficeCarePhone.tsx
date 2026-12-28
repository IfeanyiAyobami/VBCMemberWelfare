"use client";
/* Phone layer for the screens drawn by care-runtime.js (Overview, Celebrations, Programmes).
   care-runtime.js and care-office.css stay untouched: this adds a block above #main, reads the
   numbers the runtime has already drawn, and adds a week strip. Every number shown comes from the
   page or from /api/work; nothing is invented. */
import { useEffect, useState } from "react";
import { Upcoming, useProgrammes } from "./Upcoming";
import ChurchAdminDialog from "./ChurchAdminDialog";
import { createPortal } from "react-dom";
import type { StaffIdentity } from "@/lib/auth/types";
import OfficePhone, { OIcon, OfficeBar, WorkRing, addProgramme, greeting, initialsOf, officeGo, OfficeTheme, usePhone, useWorkHome, workParts, type OfficeWhere } from "./OfficePhone";

type Snapshot = { route: string; active: string; newer: string; celebrations: string };
const routeOf = () => (window.location.pathname.replace(/^\/+/, "").split("/")[0] || "overview");

function read(main: HTMLElement): Snapshot {
  const metric = (i: number) => main.querySelectorAll(".vbc-metric strong")[i]?.textContent?.trim() || "—";
  return {
    route: routeOf(),
    active: metric(0),
    newer: metric(1),
    celebrations: metric(3),
  };
}

export default function OfficeCarePhone({ staff }: { staff: StaffIdentity }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const home = useWorkHome(staff);
  const phone = usePhone();
  const canEdit = staff.role !== "viewer";
  const [route0, setRoute0] = useState("overview");
  const programmes = useProgrammes(route0);
  const [quick,setQuick]=useState<HTMLElement|null>(null);
  const [agenda,setAgenda]=useState<HTMLElement|null>(null);
  const [creating,setCreating]=useState(false);
  const admin=staff.role==="administrator";
  const opener=admin?<button type="button" className="oca-open" onClick={()=>setCreating(true)}><OIcon n="plus" s={18}/>Create Church Administrator</button>:null;
  useEffect(() => {
    const main = document.querySelector<HTMLElement>("#care-app #main");
    if (!main) return;
    let top = document.querySelector<HTMLElement>("#care-app .op-top");
    if (!top) {
      top = document.createElement("div");
      top.className = "op-top";
      main.before(top);
    }
    setHost(top);
    const update = () => {
      setQuick(main.querySelector<HTMLElement>(".vbc-quick-panel .vbc-panel-head"));
      setAgenda(main.querySelector<HTMLElement>(".vbc-programmes-shortcut"));
      const next = read(main);
      setSnap(next);
      setRoute0(next.route);
    };
    update();
    const o = new MutationObserver(update);
    o.observe(main, { childList: true, subtree: true });
    window.addEventListener("popstate", update);
    return () => {
      o.disconnect();
      window.removeEventListener("popstate", update);
    };
  }, []);
  const route = snap?.route || "overview";
  // Retain the original saved-record cards as a fallback until our dated agenda is ready.
  useEffect(()=>{
    if(!agenda || !programmes) return;
    const fallback = agenda.querySelector<HTMLElement>(":scope > .vbc-upcoming-grid, :scope > .vbc-panel-empty");
    if(!fallback)return;
    fallback.remove();
    return ()=>{agenda.append(fallback);};
  },[agenda,!!programmes]);
  const where: OfficeWhere = (["overview", "celebrations", "programmes"].includes(route) ? route : "other") as OfficeWhere;
  useEffect(() => {
    document.documentElement.dataset.officeRoute = route;
    return () => {
      delete document.documentElement.dataset.officeRoute;
    };
  }, [route]);
  const ft = home?.counts ? ["visitors", "ihf", "converts"].reduce((a, k) => a + (home.counts![k] || 0), 0) : null;
  const clickRuntime = (action: string) => document.querySelector<HTMLButtonElement>(`#care-app [data-action="${action}"]`)?.click();
  const top =
    route === "overview" ? (
      <div className="op-home">
        <div className="op-hello">
          <span className="op-photo">{initialsOf(staff.display_name)}</span>
          <div>
            <small>{greeting()}</small>
            <strong>{staff.display_name}</strong>
          </div>
          <OfficeTheme />
          <button type="button" className="op-round op-bell" aria-label={home && workParts(home).length ? `My work today, ${workParts(home).reduce((a, p) => a + p.n, 0)} waiting` : "My work today"} onClick={() => window.location.assign("/today")}>
            <OIcon n="bell" />
            {!!home && workParts(home).length > 0 && <i aria-hidden="true" />}
          </button>
        </div>
        <section className="op-hero" aria-label="Active members">
          <div className="op-hero-top">
            <span className="op-caps">ACTIVE MEMBERS</span>
            <span className="op-datepill"><OIcon n="cal" s={14} />{new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date())}</span>
          </div>
          <div className="op-hero-row">
            <div className="op-hero-num">
              {snap?.active ?? "—"}
              <span> people</span>
            </div>
            <div className="op-hero-side">
              <strong>{snap?.newer ?? "—"} new</strong>
              <small>members &amp; visitors</small>
            </div>
          </div>
        </section>
        <div className="op-quick">
          {canEdit ? (
            <>
              <button type="button" className="op-qtile" onClick={() => window.location.assign("/members?add=1")}><span className="op-disc t-violet"><OIcon n="plus" s={20} /></span>Add<br />member</button>
              <button type="button" className="op-qtile" onClick={() => window.location.assign("/guests?add=1")}><span className="op-disc t-green"><OIcon n="card" s={20} /></span>Guest<br />card</button>
            </>
          ) : (
            <>
              <button type="button" className="op-qtile" onClick={() => window.location.assign("/members?find=1")}><span className="op-disc t-violet"><OIcon n="search" s={20} /></span>Find<br />member</button>
              <button type="button" className="op-qtile" onClick={() => window.location.assign("/guests")}><span className="op-disc t-green"><OIcon n="card" s={20} /></span>View guest<br />cards</button>
            </>
          )}
          {canEdit && programmes?.canEdit !== false ? (
            <button type="button" className="op-qtile" onClick={addProgramme}><span className="op-disc t-amber"><OIcon n="cal" s={20} /></span>New<br />event</button>
          ) : (
            <button type="button" className="op-qtile" onClick={() => officeGo("/programmes")}><span className="op-disc t-amber"><OIcon n="cal" s={20} /></span>Pro-<br />grammes</button>
          )}
          <button type="button" className="op-qtile" onClick={() => officeGo("/celebrations")}><span className="op-disc t-pink"><OIcon n="gift" s={20} /></span>Greet<br />today</button>
        </div>
        {opener}
        {home && (() => {
          const parts = workParts(home);
          const [lead, ...rest] = parts;
          return (
            <a className="op-ringcard" href="/today">
              <WorkRing parts={parts} size={84} stroke={9} />
              <span className="op-ring-text">
                <strong>{lead ? `${lead.n} ${lead.label}` : "All clear"}</strong>
                <small>{rest.length ? `+ ${rest.reduce((a, p) => a + p.n, 0)} more to check` : lead ? "My work today" : "Nothing waiting for you"}</small>
                {home.overdue ? <em className="late">{home.overdue} care {home.overdue === 1 ? "task" : "tasks"} overdue</em> : <em>{lead ? "Open My work today" : "Keep going!"}</em>}
              </span>
              <OIcon n="next" s={20} />
            </a>
          );
        })()}
        <div className="op-stats">
          <a className="op-stat" href="/guests"><span className="op-disc t-violet"><OIcon n="card" s={20} /></span><span><small>Guest cards to check</small><b>{home ? home.guestQueue : "—"}</b></span></a>
          <a className="op-stat" href="/followups"><span className="op-disc t-green"><OIcon n="check" s={20} /></span><span><small>In Follow Through</small><b>{ft ?? "—"}</b></span></a>
          <button type="button" className="op-stat" onClick={() => officeGo("/celebrations")}><span className="op-disc t-pink"><OIcon n="gift" s={20} /></span><span><small>Celebrations today</small><b>{snap?.celebrations ?? "—"}</b></span></button>
          <button type="button" className="op-stat" onClick={() => officeGo("/programmes")}><span className="op-disc t-amber"><OIcon n="cal" s={20} /></span><span><small>Upcoming programmes</small><b>{programmes?.upcoming.length ?? "—"}</b></span></button>
        </div>
      </div>
    ) : route === "celebrations" ? (
      <OfficeBar title="Celebrations" />
    ) : route === "programmes" ? (
      <OfficeBar
        title="Programmes"
        right={
          canEdit && programmes?.canEdit ? (
            <button type="button" className="op-round op-round-violet" aria-label="Create programme" onClick={() => clickRuntime("add-event")}>
              <OIcon n="plus" s={22} />
            </button>
          ) : undefined
        }
      />
    ) : <OfficeBar title="Church Office" />;
  return (
    <>
      {route==="overview" && <>
        {!phone && quick && admin && createPortal(opener,quick)}
        {admin && creating && <ChurchAdminDialog close={()=>setCreating(false)}/>}
        {agenda && programmes && <Upcoming target={agenda} schedule={programmes} phone={phone}/>}
      </>}
      {phone && host && top && createPortal(top, host)}
      <OfficePhone staff={staff} where={where} />
    </>
  );
}
