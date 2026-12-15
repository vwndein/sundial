import PlannerApp from "./PlannerApp";
import { currentUserId, providerIds } from "@/auth";

export const dynamic = "force-dynamic";

export default async function PlanPage({ params }: { params: Promise<{ plan: string; year: string }> }) {
  const { plan, year } = await params;
  const signedIn = Boolean(await currentUserId());
  return <PlannerApp plan={plan.toUpperCase()} year={Number(year)} signedIn={signedIn} canSignIn={providerIds.length > 0} />;
}
