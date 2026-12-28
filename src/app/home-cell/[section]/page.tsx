import { notFound, redirect } from "next/navigation";
import { actor } from "@/lib/home-cell/admin";
import { sections, type Section } from "@/lib/home-cell/model";
import HomeCellWorkspace from "@/components/home-cell/HomeCellWorkspace";
import CoordinatorApp, {
  type View,
} from "@/components/home-cell/CoordinatorApp";
import { isLeaderOnly } from "@/lib/home-cell/leader-week";
export const dynamic = "force-dynamic";
/** v4.14.3: classic addresses open the same screen in the Coordinator app, so there is one design. */
const VIEW: Record<Section, View> = {
  overview: "home",
  areas: "cells",
  cells: "cells",
  members: "people",
  attendance: "attendance",
  finances: "finances",
  visitors: "visitors",
  reports: "reports",
  communications: "announce",
  leaders: "leaders",
  settings: "settings",
};
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section } = await params;
  if (!sections.includes(section as Section)) notFound();
  const a = await actor(true).catch(() => null);
  if (!a) redirect("/home-cell/login");
  if (a.user.app_metadata?.hco_cell_login_for) redirect("/home-cell");
  if (a.user.app_metadata?.hco_password_change_required === true)
    redirect("/home-cell/activate?temporary=1");
  const q = await searchParams;
  // v4.21: Cell and Area Leaders use their own app. The old full-office pages open only with an explicit ?full=1.
  if (q.full !== "1" && isLeaderOnly(a.assignments, a.churchAdmin)) redirect("/home-cell");
  if (q.full !== "1" && !isLeaderOnly(a.assignments, a.churchAdmin))
    return <CoordinatorApp initialView={VIEW[section as Section]} />;
  return <HomeCellWorkspace section={section as Section} />;
}
