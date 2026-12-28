import WorkToday from "@/components/work/WorkToday";
import AccountSwitch from "@/components/AccountSwitch";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import JourneyDesk from "@/components/JourneyDesk";
import ConvertCare from "@/components/journey/ConvertCare";
import CareTeams from "@/components/journey/CareTeams";
import CareApp from "@/components/CareApp";
import MemberDesk from "@/components/MemberDesk";
import StaffAccess from "@/components/StaffAccess";
import { isCareRoute } from "@/lib/routes";
import { getStaffSession } from "@/lib/auth/staff";
import Centre from "@/components/reconciliation/Centre";
import { isMemberId } from "@/lib/members/model";

export const dynamic = "force-dynamic";

export default async function CarePage({
  params,
}: {
  params: Promise<{ screen?: string[] }>;
}) {
  const { screen = [] } = await params;
  const path = screen.join("/");
  if (!isCareRoute(path)) notFound();
  const session = await getStaffSession();
  if (session.status === "configuration")
    return <StaffAccess configurationMessage={session.message} />;
  if (session.status === "unavailable")
    return (
      <StaffAccess initialMessage="We cannot verify staff access right now. Please try again shortly." />
    );
  if (session.status === "forbidden") redirect("/access?reason=staff");
  if (session.status === "unauthenticated")
    redirect("/access?next=" + encodeURIComponent("/" + (path || "overview")));
  // v4.17: Friends (Follow Through counsellors) may open recent-convert care; the database limits them to their own people.
  if (path === "reconciliation") {
    if (session.staff.role !== "administrator") redirect("/today");
    return <Centre user={session.staff.user_id}/>;
  }
  if (path === "today") return <WorkToday staff={session.staff} />;
  if (path === "converts") return <ConvertCare />;
  if (path === "care-teams") return <CareTeams />;
  if (session.staff.role === "followup_worker" && path !== "followups")
    return (
      <AccountSwitch
        name={session.staff.display_name}
        userId={session.staff.user_id}
      />
    );
  if (path === "followups") {
    const client = await createClient();
    const scope = await client.rpc("care_journey_register", {
      p_member: null,
      p_search: "",
      p_page: 0,
      p_view: "all",
      p_stage: "all",
    });
    const caps = scope.data?.capabilities;
    if (scope.error || !caps)
      return (
        <StaffAccess initialMessage="We cannot verify dashboard access right now. Please try again." />
      );
    const friendOnly = !!caps.friend && !caps.coordinator && !caps.foundation;
    return <JourneyDesk staff={session.staff} friendOnly={friendOnly} />;
  }
  if (path === "guests") return <MemberDesk staff={session.staff} guestMode />;
  if (screen[0] === "guest" && isMemberId(screen[1]))
    return <MemberDesk staff={session.staff} guestMode guestId={screen[1]} />;
  if (path === "members") return <MemberDesk staff={session.staff} />;
  if (screen[0] === "profile" && isMemberId(screen[1]))
    return <MemberDesk staff={session.staff} memberId={screen[1]} />;
  return <CareApp staff={session.staff} />;
}
