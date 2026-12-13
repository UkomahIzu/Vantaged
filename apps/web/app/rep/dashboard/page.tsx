import type { Metadata } from "next";
import { RepDashboardClient } from "../../../client/Rep dashboard/RepDashboardClient";

export const metadata: Metadata = {
  title: "Representative Console | Vantaged",
  description:
    "Permission-gated Client Representative workspace for delegated construction oversight.",
};

export default function RepDashboardPage() {
  return <RepDashboardClient />;
}
