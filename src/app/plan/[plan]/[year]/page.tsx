import PlannerApp from "./PlannerApp";

export default async function PlanPage({ params }: { params: Promise<{ plan: string; year: string }> }) {
  const { plan, year } = await params;
  return <PlannerApp plan={plan.toUpperCase()} year={Number(year)} />;
}
