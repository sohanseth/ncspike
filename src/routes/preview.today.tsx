/**
 * /preview/today: a labelled simulation of the Today home (composition A, docs/29) drawn from FIXTURE_05 only.
 * No sign-in, no backend, nothing saved. Remove this file and src/components/today to roll back.
 */
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { TodayPreview } from "@/components/today/TodayPreview";
import { stateKeyOf, tabOf } from "@/lib/today/preview";

export const Route = createFileRoute("/preview/today")({
  validateSearch: (search: Record<string, unknown>): { state?: string; tab?: string } => {
    const state = search["state"];
    const tab = search["tab"];
    return {
      ...(typeof state === "string" && state ? { state } : {}),
      ...(typeof tab === "string" && tab ? { tab } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Today preview (simulation) — NeuralConnexions" },
      { name: "description", content: "A simulation of the Today home using made-up data only. Nothing is saved or sent." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Today preview (simulation) — NeuralConnexions" },
      { property: "og:description", content: "A simulation of the Today home using made-up data only." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PreviewToday,
});

function PreviewToday() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const stateKey = stateKeyOf(search.state);
  const tab = tabOf(search.tab);
  return (
    <TodayPreview
      stateKey={stateKey}
      tab={tab}
      onState={(state) => void navigate({ to: ".", search: (prev) => ({ ...(prev.tab ? { tab: prev.tab } : {}), ...(state === "urgent" ? {} : { state }) }) })}
      onReset={() => {
        void navigate({ to: ".", search: {} });
        toast("Preview reset.");
      }}
    />
  );
}
