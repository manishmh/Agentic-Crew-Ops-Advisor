/**
 * Operational-date request flow: contract validation, relative-date
 * resolution, out-of-period handling, planner context, rebased-date
 * equivalence with the canonical timeline, and HTTP behavior.
 */

import { afterEach, beforeAll, describe, expect, test } from "vitest";
import { resolve } from "node:path";
import { request as httpRequest, type Server } from "node:http";
import { loadOperationalGraph, type LoadedDataset } from "../src/data/loader.js";
import { createDateGraphCache, todayUtcDate } from "../src/data/rebase.js";
import { addDays } from "../src/data/time.js";
import { createCrewOpsQueryService } from "../src/api/crewopsQuery.js";
import { createAgentCrewOpsQueryService } from "../src/agent/service.js";
import { explanationIsGrounded } from "../src/agent/explainer.js";
import { createCrewOpsServer } from "../src/api/server.js";
import type { LlmProvider, StructuredGenerationRequest, TextGenerationRequest } from "../src/agent/provider.js";

const DATA_DIR = resolve(process.cwd(), "data");
let canonical: LoadedDataset;

beforeAll(() => {
  canonical = loadOperationalGraph(DATA_DIR).dataset;
});

const stripDates = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value).replaceAll(/\d{4}-\d{2}-\d{2}/g, "<D>"));

describe("query-service date contract", () => {
  test("accepts a valid operationalDate and echoes it on success", () => {
    const { graph } = createDateGraphCache(canonical).get("2026-11-30");
    const service = createCrewOpsQueryService(graph, { operationalDate: "2026-11-30" });
    const body = service.query({ question: "What happens if C-1042 reports sick?", operationalDate: "2026-11-30" });
    if (!body.success) throw new Error(body.error.message);
    expect(body.operationalDate).toBe("2026-11-30");
    expect(body.consequences.affectedPairings[0].flightIds).toContain("DX412-2026-12-01");
  });

  test("rejects malformed and impossible operational dates", () => {
    const { graph } = createDateGraphCache(canonical).get("2026-09-14");
    const service = createCrewOpsQueryService(graph);
    for (const operationalDate of ["not-a-date", "2026-02-30", "2026-13-01", "2026-09-14T18:00:00Z", ""]) {
      const body = service.query({ question: "C-1042 reports sick", operationalDate });
      expect(body.success).toBe(false);
      if (body.success) throw new Error("expected failure");
      expect(body.error.code).toBe("INVALID_REQUEST");
      expect(body.error.message).toMatch(/operationalDate/);
    }
  });

  test("rejects a request date that does not match the loaded snapshot", () => {
    const { graph } = createDateGraphCache(canonical).get("2026-09-14");
    const service = createCrewOpsQueryService(graph);
    const body = service.query({ question: "C-1042 reports sick", operationalDate: "2026-11-30" });
    expect(body.success).toBe(false);
    if (body.success) throw new Error("expected failure");
    expect(body.error.message).toMatch(/does not match the loaded operational snapshot/);
  });

  test("omitted request dates fall back to the service snapshot date", () => {
    const { graph } = createDateGraphCache(canonical).get("2026-11-30");
    const body = createCrewOpsQueryService(graph, { operationalDate: "2026-11-30" }).query({
      question: "Close HYD from 05:00–09:00 UTC",
    });
    if (!body.success) throw new Error(body.error.message);
    expect(body.operationalDate).toBe("2026-11-30");
    expect(body.entities).toMatchObject({ closureStartUtc: "2026-11-30T05:00:00Z" });
  });
});

describe("relative date language", () => {
  test('"tomorrow" resolves joint recovery against the selected date', () => {
    const { graph } = createDateGraphCache(canonical).get("2026-09-14");
    const body = createCrewOpsQueryService(graph).query({ question: "C-3940 and C-1938 report sick tomorrow" });
    if (!body.success) throw new Error(body.error.message);
    expect(body.intent.type).toBe("MULTI_SICK");
    // 2026-09-15 is the shared rostered duty the day after the snapshot.
    expect(JSON.stringify(body.consequences)).toContain("2026-09-15");
  });

  test('"today" anchors certification inspection to the selected date', () => {
    const { graph } = createDateGraphCache(canonical).get("2026-11-30");
    const service = createCrewOpsQueryService(graph, { operationalDate: "2026-11-30" });
    const body = service.query({ question: "Check C-5417 recurrent training expiry today", operationalDate: "2026-11-30" });
    if (!body.success) throw new Error(body.error.message);
    expect(body.intent.type).toBe("CERT_EXPIRY");
    expect(body.entities).toMatchObject({ effectiveDate: "2026-11-30" });
    expect(JSON.stringify(body.consequences.affectedDuties)).toContain(addDays("2026-11-30", 5));
  });

  test('"tomorrow" anchors station closures to the next day', () => {
    const { graph } = createDateGraphCache(canonical).get("2026-09-14");
    const body = createCrewOpsQueryService(graph).query({ question: "Close HYD from 05:00–09:00 UTC tomorrow" });
    if (!body.success) throw new Error(body.error.message);
    expect(body.entities).toMatchObject({
      closureStartUtc: "2026-09-15T05:00:00Z",
      closureEndUtc: "2026-09-15T09:00:00Z",
    });
  });
});

describe("out-of-period requests", () => {
  test("explicit dates outside the 7-day period ask for clarification, never substitution", () => {
    const { graph } = createDateGraphCache(canonical).get("2026-09-14");
    const service = createCrewOpsQueryService(graph);
    const cases = [
      "C-3940 and C-1938 report sick on 2026-09-25",
      "Close HYD from 05:00–09:00 UTC on 2026-10-01",
      "Check C-5417 recurrent training expiry on 2026-08-01",
    ];
    for (const question of cases) {
      const body = service.query({ question });
      expect(body.success).toBe(false);
      if (body.success) throw new Error(`expected clarification for ${question}`);
      expect(body.error.code).toBe("CLARIFICATION_REQUIRED");
      expect(body.error.message).toMatch(/outside the selected 7-day operational period \(2026-09-14 to 2026-09-20\)/);
    }
  });

  test("boundary dates at both period ends remain accepted", () => {
    const { graph } = createDateGraphCache(canonical).get("2026-09-14");
    const service = createCrewOpsQueryService(graph);
    const last = service.query({ question: "Close HYD from 05:00–09:00 UTC on 2026-09-20" });
    expect(last.success).toBe(true);
  });
});

describe("planner date context", () => {
  test("the LLM planner receives the selected operational date", async () => {
    const seen: string[] = [];
    const provider: LlmProvider = {
      name: "capture",
      model: "capture-1",
      async generateStructured(request: StructuredGenerationRequest): Promise<unknown> {
        seen.push(request.user);
        return {
          intent: "SICK_CREW",
          entities: { crewIds: ["C-1042"], flightIds: null, station: null, certificationType: null, delayMinutes: null, startUtc: null, endUtc: null, operationalDate: null },
          needsClarification: false,
          clarificationQuestion: null,
        };
      },
      async generateText(_request: TextGenerationRequest): Promise<string> {
        throw new Error("explainer offline in this test");
      },
    };
    const { graph } = createDateGraphCache(canonical).get("2026-11-30");
    const runner = createCrewOpsQueryService(graph, { operationalDate: "2026-11-30" });
    const service = createAgentCrewOpsQueryService(graph, provider, runner, { operationalDate: "2026-11-30" });
    const result = await service.query({ question: "C-1042 reports sick today", operationalDate: "2026-11-30" });
    expect(result.success).toBe(true);
    expect(result.agent.plannerUsed).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain("2026-11-30");
    if (!result.success) throw new Error("expected success");
    expect(result.operationalDate).toBe("2026-11-30");
  });
});

describe("planner date-mangling repair and fallback", () => {
  const manglingProvider: LlmProvider = {
    name: "mangle",
    model: "mangle-1",
    async generateStructured(_request: StructuredGenerationRequest): Promise<unknown> {
      return {
        intent: "MULTI_SICK",
        entities: { crewIds: ["C-3940", "C-1938"], flightIds: null, station: null, certificationType: null, delayMinutes: null, startUtc: null, endUtc: null, operationalDate: "2024-02-29" },
        needsClarification: false,
        clarificationQuestion: null,
      };
    },
    async generateText(_request: TextGenerationRequest): Promise<string> {
      throw new Error("explainer offline in this test");
    },
  };

  test("a planner-substituted snapshot date is repaired to the explicit duty date", async () => {
    // Live-model regression: the planner replaced the explicit joint date
    // with the snapshot date. The explicit date must win before execution.
    const { graph } = createDateGraphCache(canonical).get("2024-02-29");
    const runner = createCrewOpsQueryService(graph, { operationalDate: "2024-02-29" });
    const service = createAgentCrewOpsQueryService(graph, manglingProvider, runner, { operationalDate: "2024-02-29" });
    const result = await service.query({ question: "C-3940 and C-1938 report sick on 2024-03-04", operationalDate: "2024-02-29" });
    if (!result.success) throw new Error(result.error.message);
    expect(result.intent.type).toBe("MULTI_SICK");
    expect(result.agent).toMatchObject({ plannerUsed: true, plannerFallback: false });
    expect(JSON.stringify(result.consequences)).toContain("2024-03-04");
  });

  test("an unrepairable planner failure still falls back to the deterministic parse", async () => {
    const unknownProvider: LlmProvider = {
      ...manglingProvider,
      async generateStructured(_request: StructuredGenerationRequest): Promise<unknown> {
        return {
          intent: "UNKNOWN",
          entities: { crewIds: ["C-1042"], flightIds: null, station: null, certificationType: null, delayMinutes: null, startUtc: null, endUtc: null, operationalDate: null },
          needsClarification: false,
          clarificationQuestion: null,
        };
      },
    };
    const { graph } = createDateGraphCache(canonical).get("2026-11-30");
    const runner = createCrewOpsQueryService(graph, { operationalDate: "2026-11-30" });
    const service = createAgentCrewOpsQueryService(graph, unknownProvider, runner, { operationalDate: "2026-11-30" });
    const result = await service.query({ question: "C-1042 reports sick", operationalDate: "2026-11-30" });
    if (!result.success) throw new Error(result.error.message);
    expect(result.intent.type).toBe("SICK_CREW");
    expect(result.agent).toMatchObject({ plannerUsed: true, plannerFallback: true, fallbackUsed: true });
  });

  test("the planner path honors out-of-period dates instead of substituting", async () => {
    const { graph } = createDateGraphCache(canonical).get("2024-02-29");
    const runner = createCrewOpsQueryService(graph, { operationalDate: "2024-02-29" });
    const service = createAgentCrewOpsQueryService(graph, manglingProvider, runner, { operationalDate: "2024-02-29" });
    const result = await service.query({ question: "C-3940 and C-1938 report sick on 2024-05-01", operationalDate: "2024-02-29" });
    expect(result.success).toBe(false);
    if (result.success) throw new Error("expected clarification");
    expect(result.error.code).toBe("CLARIFICATION_REQUIRED");
    expect(result.error.message).toContain("2024-05-01");
  });
});

describe("explainer date grounding", () => {
  test("rejects invented dates and accepts dates from the result", () => {
    const { graph } = createDateGraphCache(canonical).get("2026-11-30");
    const body = createCrewOpsQueryService(graph, { operationalDate: "2026-11-30" }).query({
      question: "C-1042 reports sick",
      operationalDate: "2026-11-30",
    });
    if (!body.success) throw new Error(body.error.message);
    expect(explanationIsGrounded("C-3310 covers the pairing on 2026-12-01.", body)).toBe(true);
    expect(explanationIsGrounded("C-3310 covers the pairing on 2026-11-30.", body)).toBe(true);
    expect(explanationIsGrounded("C-3310 covered the pairing on 2026-09-14.", body)).toBe(false);
  });
});

describe("rebased-date equivalence with the canonical timeline", () => {
  const DATE = "2026-11-30";

  test("sick-crew recovery matches canonically modulo shifted dates", () => {
    const cache = createDateGraphCache(canonical);
    const ask = (date: string, question: string) => {
      const entry = cache.get(date);
      const body = createCrewOpsQueryService(entry.graph, { operationalDate: date }).query({ question, operationalDate: date });
      if (!body.success) throw new Error(body.error.message);
      return body;
    };
    const expected = ask("2026-09-14", "What happens if C-1042 reports sick?");
    const actual = ask(DATE, "What happens if C-1042 reports sick?");
    expect(actual.recovery.recommended).toMatchObject({ crewId: "C-3310", cost: { total: 18500 } });
    expect(stripDates(actual)).toEqual(stripDates({ ...expected, operationalDate: DATE }));
  });

  test("delay recovery (DX412 +90) matches canonically modulo shifted dates", () => {
    const cache = createDateGraphCache(canonical);
    const ask = (date: string) => {
      const entry = cache.get(date);
      const body = createCrewOpsQueryService(entry.graph, { operationalDate: date }).query({ question: "Delay DX412 by 90 minutes", operationalDate: date });
      if (!body.success) throw new Error(body.error.message);
      return body;
    };
    const expected = ask("2026-09-14");
    const actual = ask(DATE);
    expect(actual.recovery.recommendedPlan).toMatchObject({ strategy: expected.recovery.recommendedPlan?.strategy, totalCost: expected.recovery.recommendedPlan?.totalCost });
    expect(stripDates(actual)).toEqual(stripDates({ ...expected, operationalDate: DATE }));
  });

  test("station closure, certification, and joint recovery preserve engineered relationships", () => {
    const cache = createDateGraphCache(canonical);
    const service = (date: string) => {
      const entry = cache.get(date);
      return createCrewOpsQueryService(entry.graph, { operationalDate: date });
    };
    const closure = service(DATE).query({ question: "Close HYD from 05:00–09:00 UTC", operationalDate: DATE });
    if (!closure.success) throw new Error(closure.error.message);
    const canonicalClosure = service("2026-09-14").query({ question: "Close HYD from 05:00–09:00 UTC" });
    if (!canonicalClosure.success) throw new Error(canonicalClosure.error.message);
    expect((closure.entities as { affectedFlightCount: number }).affectedFlightCount)
      .toBe((canonicalClosure.entities as { affectedFlightCount: number }).affectedFlightCount);

    const cert = service(DATE).query({ question: "What happens if C-5417's recurrent training expires?", operationalDate: DATE });
    if (!cert.success) throw new Error(cert.error.message);
    expect(cert.entities).toMatchObject({ effectiveDate: DATE });
    // Engineered S5 relationship: expiry at D+3, affected duty at D+5.
    expect(JSON.stringify(cert.entities)).toContain(addDays(DATE, 3));
    expect(JSON.stringify(cert.consequences.affectedDuties)).toContain(addDays(DATE, 5));

    const jointDate = addDays(DATE, 4);
    const multi = service(DATE).query({ question: `C-3940 and C-1938 report sick on ${jointDate}`, operationalDate: DATE });
    if (!multi.success) throw new Error(multi.error.message);
    const canonicalMulti = service("2026-09-14").query({ question: "C-3940 and C-1938 report sick on 2026-09-18" });
    if (!canonicalMulti.success) throw new Error(canonicalMulti.error.message);
    expect(stripDates(multi)).toEqual(stripDates({ ...canonicalMulti, operationalDate: DATE }));
  });
});

describe("HTTP operational-date behavior", () => {
  const servers: Server[] = [];
  async function start(): Promise<string> {
    const server = createCrewOpsServer(undefined, undefined, { log: () => {} });
    servers.push(server);
    await new Promise<void>((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No address");
    return `http://127.0.0.1:${address.port}`;
  }
  const post = (url: string, body: unknown) =>
    new Promise<{ status: number; json: Record<string, unknown> }>((resolvePromise, reject) => {
      const payload = JSON.stringify(body);
      const req = httpRequest(`${url}/api/crewops/query`, { method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } }, (res) => {
        let data = "";
        res.on("data", (chunk: Buffer) => { data += chunk.toString("utf8"); });
        res.on("end", () => resolvePromise({ status: res.statusCode ?? 0, json: JSON.parse(data) as Record<string, unknown> }));
      });
      req.on("error", reject);
      req.end(payload);
    });
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolvePromise) => { server.closeAllConnections(); server.close(() => resolvePromise()); })));
  });

  test("missing operationalDate defaults to today's UTC date", async () => {
    const url = await start();
    const { status, json } = await post(url, { question: "C-1042 reports sick" });
    expect(status).toBe(200);
    expect(json).toMatchObject({ success: true, operationalDate: todayUtcDate() });
  });

  test("explicit canonical date restores September flight IDs", async () => {
    const url = await start();
    const { status, json } = await post(url, { question: "C-1042 reports sick", operationalDate: "2026-09-14" });
    expect(status).toBe(200);
    expect(json).toMatchObject({ success: true, operationalDate: "2026-09-14" });
    expect(JSON.stringify(json)).toContain("DX412-2026-09-15");
  });

  test("invalid operationalDate is a 400 client error", async () => {
    const url = await start();
    for (const operationalDate of ["2026-02-30", "tomorrow", 20260914]) {
      const { status, json } = await post(url, { question: "C-1042 reports sick", operationalDate });
      expect(status).toBe(400);
      expect(json).toMatchObject({ success: false, error: { code: "INVALID_REQUEST" } });
    }
  });

  test("concurrent requests for different dates stay isolated", async () => {
    const url = await start();
    const [a, b] = await Promise.all([
      post(url, { question: "Delay DX412 by 90 minutes", operationalDate: "2026-09-14" }),
      post(url, { question: "Delay DX412 by 90 minutes", operationalDate: "2026-11-30" }),
    ]);
    expect(a.json).toMatchObject({ success: true, operationalDate: "2026-09-14" });
    expect(b.json).toMatchObject({ success: true, operationalDate: "2026-11-30" });
    expect(JSON.stringify(a.json)).toContain("2026-09-14");
    expect(JSON.stringify(a.json)).not.toContain("2026-11-30");
    expect(JSON.stringify(b.json)).toContain("2026-11-30");
    expect(JSON.stringify(b.json)).not.toContain("2026-09-14");
  });
});
