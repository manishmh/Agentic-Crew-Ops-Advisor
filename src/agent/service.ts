import type { OperationalGraph } from "../data/graph.js";
import { createCrewOpsQueryService, outOfPeriodFailure, type CrewOpsQueryRequest, type CrewOpsQueryResponse } from "../api/crewopsQuery.js";
import { isValidOperationalDate } from "../data/rebase.js";
import { executePlan, type Tier2QueryRunner } from "./controller.js";
import { explainResult } from "./explainer.js";
import { planQuestion } from "./planner.js";
import type { LlmProvider } from "./provider.js";
import type { AgentCrewOpsResponse, AgentMetadata, PlannerPlan } from "./types.js";

/**
 * Align planner entities with deterministic extraction: when the question
 * carries exactly one explicit ISO date, it is the duty date — a planner
 * operationalDate that differs (typically the snapshot substituted by
 * mistake) is repaired before execution. Ambiguous multi-date questions
 * are left to the planner.
 */
function repairPlannerDate(plan: PlannerPlan, question: string): PlannerPlan {
  if (plan.needsClarification) return plan;
  if (plan.intent !== "CERT_EXPIRY" && plan.intent !== "MULTI_SICK" && plan.intent !== "STATION_CLOSURE") return plan;
  const explicit = [...new Set(question.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [])].filter(isValidOperationalDate);
  if (explicit.length !== 1 || plan.entities.operationalDate === explicit[0]) return plan;
  return { ...plan, entities: { ...plan.entities, operationalDate: explicit[0] } };
}

const elapsed = (start: number) => Math.max(0, Date.now() - start);

export interface AgentQueryServiceOptions {
  /**
   * Snapshot date the supplied graph was built for. Used as the planner
   * context and the deterministic fallback date when a request omits it.
   * Defaults to the runner's date (which itself defaults to the graph's).
   */
  operationalDate?: string;
}

export function createAgentCrewOpsQueryService(graph: OperationalGraph, provider?: LlmProvider, runner: Tier2QueryRunner = createCrewOpsQueryService(graph), options: AgentQueryServiceOptions = {}) {
  return { async query(request: CrewOpsQueryRequest): Promise<AgentCrewOpsResponse> {
    const agent: AgentMetadata = { plannerUsed: false, plannerFallback: false, explainerUsed: false, fallbackUsed: false, provider: provider?.name, model: provider?.model, plannerMs: 0, toolMs: 0, explainerMs: 0 };
    if (!request || typeof request.question !== "string" || request.question.trim().length === 0) {
      agent.plannerFallback = true; agent.fallbackUsed = true;
      const toolStart = Date.now(); const invalid = runner.query(request); agent.toolMs = elapsed(toolStart);
      return { ...invalid, agent };
    }
    // One date for the whole request: planner context, deterministic parsing,
    // and the date-adjusted graph all agree on it.
    const operationalDate = request.operationalDate ?? options.operationalDate ?? runner.operationalDate;
    const datedRequest: CrewOpsQueryRequest = operationalDate ? { ...request, operationalDate } : request;
    // The planner path must honor explicit out-of-period dates exactly like
    // the deterministic parser instead of substituting the snapshot date.
    if (operationalDate) {
      const outOfPeriod = outOfPeriodFailure(request.question, operationalDate);
      if (outOfPeriod) return { ...outOfPeriod, agent };
    }
    let result: CrewOpsQueryResponse;
    let plannerFailed = false;
    if (provider) {
      const start = Date.now();
      try {
        const plan = await planQuestion(provider, request.question, { operationalDate }); agent.plannerUsed = true; agent.plannerMs = elapsed(start);
        const repaired = repairPlannerDate(plan, request.question);
        const toolStart = Date.now(); result = executePlan(graph, runner, repaired);
        // A provider may misroute (UNKNOWN for supported wording) or mangle an
        // explicit entity (e.g. substitute the snapshot date for an explicit
        // duty date). The deterministic parser is authoritative for supported
        // wording, so whenever it recognizes the original question, prefer it.
        // An explicit clarification request still stands without tool execution.
        if (!result.success && !plan.needsClarification) {
          const parsed = runner.query(datedRequest);
          if (parsed.success) { result = parsed; agent.plannerFallback = true; agent.fallbackUsed = true; }
        }
        agent.toolMs = elapsed(toolStart);
      } catch {
        agent.plannerUsed = true; agent.plannerFallback = true; agent.fallbackUsed = true; agent.plannerMs = elapsed(start); plannerFailed = true;
        const toolStart = Date.now(); result = runner.query(datedRequest); agent.toolMs = elapsed(toolStart);
      }
    } else {
      agent.plannerFallback = true; agent.fallbackUsed = true;
      const toolStart = Date.now(); result = runner.query(datedRequest); agent.toolMs = elapsed(toolStart);
    }
    if (!result.success) return { ...result, agent };
    let naturalLanguageAnswer = result.summary;
    if (provider && !plannerFailed) {
      const start = Date.now();
      try { naturalLanguageAnswer = await explainResult(provider, result); agent.explainerUsed = true; }
      catch { agent.fallbackUsed = true; }
      finally { agent.explainerMs = elapsed(start); }
    }
    return { ...result, warnings: agent.plannerFallback ? [...result.warnings, "Agent planner unavailable or invalid; deterministic query parsing was used."] : result.warnings, naturalLanguageAnswer, agent };
  } };
}
