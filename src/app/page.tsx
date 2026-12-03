import { getCurrentUser } from "@/lib/auth";
import { listRestaurants, listZones } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { LoginView } from "@/components/LoginView";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ u?: string; t?: string }>;
}) {
  const user = await getCurrentUser();
  const params = await searchParams;

  if (!user) {
    return (
      <LoginView
        initialUsername={params.u ?? ""}
        initialToken={params.t ?? ""}
        redirectTo="/"
      />
    );
  }

  const zones = listZones();
  const restaurants = listRestaurants();

  return (
    <AppShell
      initialUser={user}
      initialZones={zones}
      initialRestaurants={restaurants}
    />
  );
}
