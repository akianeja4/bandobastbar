import { createFileRoute } from "@tanstack/react-router";
import { POSConsole, views } from "@/components/pos/console";
export const Route = createFileRoute("/")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { view?: string; stockSearch?: string; memberSearch?: string } => ({
    ...(typeof search["view"] === "string" ? { view: search["view"] } : {}),
    ...(typeof search["stockSearch"] === "string" ? { stockSearch: search["stockSearch"] } : {}),
    ...(typeof search["memberSearch"] === "string" ? { memberSearch: search["memberSearch"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Bandobast POS · Floor & service" },
      {
        name: "description",
        content:
          "Cloud-backed restaurant and bar POS with Parcel takeaway, Counter Sale, twelve tables and protected staff controls.",
      },
      { property: "og:title", content: "Bandobast POS" },
      {
        property: "og:description",
        content: "A smooth flow of service. Tables, bar orders and billing in one till.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});
function Index() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const view = views.includes(search.view ?? "") ? search.view! : "floor";
  return (
    <POSConsole
      view={view}
      onView={(v) => void navigate({ to: ".", search: { view: v } })}
      stockSearch={search.stockSearch ?? ""}
      onStockSearch={(value) =>
        void navigate({
          to: ".",
          search: { view, ...(value ? { stockSearch: value } : {}) },
          replace: true,
        })
      }
      memberSearch={search.memberSearch ?? ""}
      onMemberSearch={(value) =>
        void navigate({
          to: ".",
          search: { view, ...(value ? { memberSearch: value } : {}) },
          replace: true,
        })
      }
    />
  );
}
