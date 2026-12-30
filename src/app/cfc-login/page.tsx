import RoleSignIn from "@/components/RoleSignIn";

/* v4.25: the Foundational Class sign-in uses the shared "Who's signing in?" chooser like every other role. */
export default function Page() {
  return <RoleSignIn initial="cfc" next="/cfc" />;
}
