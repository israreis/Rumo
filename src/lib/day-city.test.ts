import { describe, expect, it } from "vitest";
import { planDayCity } from "./day-city";
import { destinationForDay, tripDays } from "./itinerary";
import type { Destination } from "./trips-api";

const d = (id: string, city: string, a: string, b: string): Destination => ({ id, city, country: "Reino Unido", arrival_date: a, departure_date: b, timezone: "Europe/London", currency: "GBP" });
const days = tripDays("2027-10-15", "2027-10-25");
const dests = [d("lon", "Londres", "2027-10-15", "2027-10-19"), d("york", "York", "2027-10-19", "2027-10-21"), d("edi", "Edimburgo", "2027-10-21", "2027-10-25")];

/** Aplica o plano em memória para conferir o resultado pelo mesmo critério do app. */
function apply(plan: ReturnType<typeof planDayCity>) {
  const rows: Destination[] = [...plan.updates, ...plan.inserts.map((r, i) => ({ ...r, id: `new${i}` }))];
  return rows.sort((a, b) => (a as any).position - (b as any).position);
}
const cityOf = (day: string, rows: Destination[]) => destinationForDay(day, rows)?.city;

describe("planDayCity", () => {
  it("passa o primeiro dia de York para Londres, estendendo Londres", () => {
    const rows = apply(planDayCity(days, dests, "2027-10-19", dests[0]!));
    expect(cityOf("2027-10-19", rows)).toBe("Londres");
    expect(cityOf("2027-10-20", rows)).toBe("York");
    expect(cityOf("2027-10-21", rows)).toBe("Edimburgo");
    expect(rows.find((r) => r.id === "lon")).toMatchObject({ arrival_date: "2027-10-15", departure_date: "2027-10-20" });
  });

  it("dia no meio de outra cidade cria um novo trecho, reaproveitando as linhas", () => {
    const plan = planDayCity(days, dests, "2027-10-23", dests[0]!);
    const rows = apply(plan);
    expect(cityOf("2027-10-22", rows)).toBe("Edimburgo");
    expect(cityOf("2027-10-23", rows)).toBe("Londres");
    expect(cityOf("2027-10-24", rows)).toBe("Edimburgo");
    expect(plan.inserts).toHaveLength(2);
    expect(plan.deletes).toEqual([]);
  });

  it("cidade nova e cidade que fica sem dias sai da viagem", () => {
    const short = [d("lon", "Londres", "2027-10-15", "2027-10-19"), d("york", "York", "2027-10-19", "2027-10-19"), d("edi", "Edimburgo", "2027-10-20", "2027-10-25")];
    const plan = planDayCity(days, short, "2027-10-19", { city: "Bath", country: "Reino Unido", timezone: "Europe/London", currency: "GBP" });
    expect(plan.deletes).toEqual(["york"]);
    expect(cityOf("2027-10-19", apply(plan))).toBe("Bath");
  });
});
