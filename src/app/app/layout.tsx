import { redirect } from "next/navigation";
import { AuthenticatedShell } from "@/components/app/authenticated-shell";
import { PLACEHOLDER_EMAIL_DOMAIN } from "@/lib/auth/server";
import { getSession } from "@/lib/auth/session";

export default async function DashboardLayout({
  children,
}: LayoutProps<"/app">) {
  const session = await getSession();

  if (!session) {
    redirect("/");
  }

  return (
    <AuthenticatedShell
      displayName={session.user.name}
      email={
        session.user.email.endsWith(`@${PLACEHOLDER_EMAIL_DOMAIN}`)
          ? null
          : session.user.email
      }
    >
      {children}
    </AuthenticatedShell>
  );
}
