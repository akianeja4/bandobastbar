import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";
import { Route } from "../routes/index";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
  it("does not accept member names as URL search state", () => {
    const validate = Route.options.validateSearch;
    if (typeof validate !== "function") throw Error("Missing search validator");
    const search = validate({ view: "memberships", memberSearch: "Private Member" });
    expect(search).not.toHaveProperty("memberSearch");
    expect(search).toHaveProperty("view", "memberships");
  });
});
