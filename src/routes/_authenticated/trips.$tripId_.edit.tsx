import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TripForm } from "@/components/trips/TripForm";
import { Splash } from "@/components/Logo";
import { getTrip, saveTrip } from "@/lib/trips-api";

export const Route = createFileRoute("/_authenticated/trips/$tripId_/edit")({
  head: () => ({
    meta: [
      { title: "Editar viagem — Rumo Trip" },
      { name: "description", content: "Atualize destinos, datas, viajantes e orçamento." },
      { property: "og:title", content: "Editar viagem — Rumo Trip" },
      { property: "og:description", content: "Atualize destinos, datas, viajantes e orçamento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EditTrip,
});

function EditTrip() {
  const { tripId } = Route.useParams();
  const { data: trip, isLoading } = useQuery({ queryKey: ["trips", tripId], queryFn: () => getTrip(tripId) });
  const navigate = useNavigate();
  const qc = useQueryClient();
  if (isLoading) return <Splash label="Abrindo a viagem…" />;
  if (!trip) return <p className="text-muted-foreground">Viagem não encontrada.</p>;
  const { id: _id, owner_id: _o, public_token: _p, trip_destinations, trip_travelers, ...rest } = trip;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex items-center gap-2">
        <Link to="/trips/$tripId" params={{ tripId }} aria-label="Voltar para a viagem"
          className="-ml-2 grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="text-3xl font-semibold">Editar viagem</h1>
      </div>
      <TripForm
        submitLabel="Salvar alterações"
        initial={{ ...rest, destinations: trip_destinations, travelers: trip_travelers }}
        onSubmit={async (v) => {
          await saveTrip(v, tripId);
          await qc.invalidateQueries({ queryKey: ["trips"] });
          navigate({ to: "/trips/$tripId", params: { tripId } });
        }}
      />
    </div>
  );
}
