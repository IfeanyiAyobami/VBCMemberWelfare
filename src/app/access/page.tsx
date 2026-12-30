import AccountSwitch from "@/components/AccountSwitch";
import { redirect } from "next/navigation";
import RoleSignIn from "@/components/RoleSignIn";
import { getStaffSession } from "@/lib/auth/staff";
import { safeNextPath } from "@/lib/auth/http";
export const dynamic = "force-dynamic";

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string; switch?: string; from?: string }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const session = await getStaffSession();
  if (session.status === "ready") {
    if (session.staff.role === "followup_worker" && next !== "/followups")
      return (
        <AccountSwitch
          name={session.staff.display_name}
          userId={session.staff.user_id}
        />
      );
    redirect(next);
  }
  const from = /^(office|leader|area|coordinator|friend|cfc|member|homecell)$/.test(params.from || "") ? params.from! : "";
  return (
    <RoleSignIn
      initial="office"
      switchedFrom={params.switch === "1" ? from : ""}
      openChooser={params.switch === "1"}
      next={next}
      configurationMessage={
        session.status === "configuration" ? session.message : ""
      }
      initialMessage={
        session.status === "unavailable"
          ? "We cannot verify staff access right now. Please try again shortly."
          : session.status === "forbidden" || params.reason === "staff"
            ? "This account does not have active staff access. Contact your church administrator."
            : params.reason === "expired"
              ? "Your session ended. Please sign in again."
              : ""
      }
    />
  );
}
