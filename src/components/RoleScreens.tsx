"use client";
/* v4.22: one place that loads each role's screens on demand, so a Friend
 * or Cell Leader never downloads the Church Office code (and the reverse). */
import dynamic from "next/dynamic";

export const WorkToday = dynamic(() => import("@/components/work/WorkToday"));
export const AccountSwitch = dynamic(() => import("@/components/AccountSwitch"));
export const JourneyDesk = dynamic(() => import("@/components/JourneyDesk"));
export const ConvertCare = dynamic(() => import("@/components/journey/ConvertCare"));
export const CareTeams = dynamic(() => import("@/components/journey/CareTeams"));
export const CareApp = dynamic(() => import("@/components/CareApp"));
export const MemberDesk = dynamic(() => import("@/components/MemberDesk"));
export const StaffAccess = dynamic(() => import("@/components/StaffAccess"));
export const Centre = dynamic(() => import("@/components/reconciliation/Centre"));
export const AppHealth = dynamic(() => import("@/components/admin/AppHealth"));
export const Privacy = dynamic(() => import("@/components/admin/Privacy"));
export const GuestPoster = dynamic(() => import("@/components/admin/GuestPoster"));
