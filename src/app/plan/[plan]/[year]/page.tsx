import PlannerApp from "./PlannerApp";
import { currentUser, providerIds } from "@/auth";

export const dynamic = "force-dynamic";

export default async function PlanPage({ params }: { params: Promise<{ plan: string; year: string }> }) {
  const { plan, year } = await params;
  const user = await currentUser().catch(() => null);
  return (
    <PlannerApp
      plan={plan.toUpperCase()}
      year={Number(year)}
      signedIn={Boolean(user)}
      canSignIn={providerIds.length > 0}
      profileCampus={user?.campus ?? null}
    />
  );
}
