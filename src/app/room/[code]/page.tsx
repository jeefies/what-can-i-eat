import { getCurrentUser } from "@/lib/auth";
import { listRestaurants, listZones } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { LoginView } from "@/components/LoginView";

export const dynamic = "force-dynamic";

export default async function RoomDeepLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ u?: string; t?: string }>;
}) {
  const { code } = await params;
  const query = await searchParams;
  const user = await getCurrentUser();

  if (!user) {
    return (
      <LoginView
        initialUsername={query.u ?? ""}
        initialToken={query.t ?? ""}
        redirectTo={`/room/${encodeURIComponent(code.toUpperCase())}`}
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
      initialTab="rooms"
      initialRoomCode={code.toUpperCase()}
    />
  );
}
