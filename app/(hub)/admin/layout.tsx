import { redirect } from "next/navigation";
import { getSession, isAdmin } from "@/lib/auth";

export default async function SystemLayout({ children }: { children: React.ReactNode }) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/");
  return children;
}
