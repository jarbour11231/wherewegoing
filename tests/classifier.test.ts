import { describe, expect, it } from "vitest";
import { classifyHeuristic, route } from "../supabase/functions/_shared/classifier.ts";

describe("classifier: is this a recommendation?", () => {
  it("named entity + endorsement → recommendation", () => {
    const c = classifyHeuristic("The new place on State St, Saffron, is incredible, go");
    expect(c.label).toBe("recommendation");
    expect(c.confidence).toBeGreaterThanOrEqual(0.7);
    expect(c.entity_candidates.length).toBeGreaterThan(0);
  });

  it("asking for ideas → query, not a rec", () => {
    expect(classifyHeuristic("Anyone know a good Thai spot?").label).toBe("query");
  });

  it("coordinating → logistics, not a rec", () => {
    expect(classifyHeuristic("Meet at Frank's at 8").label).toBe("logistics");
  });

  it("noise → chatter", () => {
    expect(classifyHeuristic("traffic on the bridge is insane rn").label).toBe("chatter");
    expect(classifyHeuristic("lol").label).toBe("chatter");
  });

  it("implicit entity → recommendation but low-confidence (route to review)", () => {
    const c = classifyHeuristic("that place we went last week was so good we have to go back");
    expect(c.label).toBe("recommendation");
    expect(c.entity_candidates).toHaveLength(0);
    expect(route(c.confidence)).toBe("review");
  });

  it("a rec that answers a prior question is caught via thread context", () => {
    const c = classifyHeuristic("Lan Larb on Mott St", { precededByQuery: true });
    expect(c.label).toBe("recommendation");
  });

  it("routing thresholds match the spec", () => {
    expect(route(0.85)).toBe("confirmed");
    expect(route(0.6)).toBe("review");
    expect(route(0.3)).toBe("discarded");
  });
});
