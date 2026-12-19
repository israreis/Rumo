import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { InviteCard } from "./InviteCard";

const rpc = vi.hoisted(() => vi.fn(async (_fn: string, _args: unknown) => ({ data: "viagem", error: null })));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

it("só entra na viagem depois do toque em Aceitar", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div"), onAccepted = vi.fn();
  const invite = { token: "t", role: "viewer" as const, trip_name: "Lisboa", start_date: null, end_date: null, owner_name: null, owner_email: "ana@x.com" };
  await act(async () => createRoot(el).render(<QueryClientProvider client={new QueryClient()}><InviteCard invite={invite} onAccepted={onAccepted} /></QueryClientProvider>));
  expect(el.textContent).toContain("ana@x.com convidou você para");
  expect(rpc).not.toHaveBeenCalled();
  await act(async () => { el.querySelector("button")!.click(); await new Promise((r) => setTimeout(r, 20)); });
  expect(rpc).toHaveBeenCalledExactlyOnceWith("accept_trip_invite", { _token: "t" });
  expect(onAccepted).toHaveBeenCalledWith("viagem");
});
