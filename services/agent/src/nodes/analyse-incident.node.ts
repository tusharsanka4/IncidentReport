import type {
  IncidentAgentState,
  IncidentAgentUpdate
} from "../agent-state.js";

import {
  analysisModel
} from "../model.js";
import { AnalysisOutputSchema } from "../analysis-output.js";
import { assessAttribution } from "../attribution-policy.js";
import { modelErrorMessage } from "../helpers/model-error.js";

import {
  isRecord
} from "../helpers/tool-data.js";

function getCandidateChangeIds(
  candidates: Record<string, unknown>[]
): Set<string> {
  const ids = new Set<string>();

  for (const candidate of candidates) {
    const change = candidate.change;

    if (
      isRecord(change) &&
      typeof change.id === "string"
    ) {
      ids.add(change.id);
    }
  }

  return ids;
}

export async function analyseIncidentNode(
  state: IncidentAgentState,
  model: Pick<typeof analysisModel, "invoke"> = analysisModel
): Promise<IncidentAgentUpdate> {
  if (!state.incident) {
    return {
      status: "FAILED",
      error:
        "Incident data is missing before analysis"
    };
  }

  if (state.candidates.length === 0) {
    return {
      status: "MANUAL_INVESTIGATION",
      error:
        "No candidate changes were found"
    };
  }

  const attribution = assessAttribution(state.incident, state.candidates);
  if (!attribution.changeId) {
    return { analysis: null, status: "MANUAL_INVESTIGATION", error: attribution.reason };
  }

  try {
    const analysis =
      AnalysisOutputSchema.parse(await model.invoke([
        {
          role: "system",
          content: `
You are an incident-attribution assistant.

Analyse only the incident and candidate-change evidence supplied to you.

Rules:
1. Do not invent incidents, changes, scores, versions, resources, or evidence.
2. probable_change_id must be one of the supplied candidate change IDs, or null.
3. Treat deterministic ranking scores as evidence, not absolute proof.
4. Keep reasoning_summary concise and evidence-based.
5. Do not expose private chain-of-thought reasoning.
6. Never claim that a remediation was executed.
7. Every remediation requires human approval.
8. Use MANUAL_INVESTIGATION when evidence is weak or inconclusive.
9. Prefer rollback only when the strongest candidate is a deployment with a known previous version.
10. Use CONFIGURATION_REVERT for configuration changes.
11. Use RESTART only when the evidence specifically supports it.
12. confidence_score must reflect the strength and consistency of the supplied evidence.
13. Return valid JSON matching the supplied schema. Every numeric value must be a JSON number written with digits: for example, "confidence_score": 0.85. Never spell out any part of a number, use percentages, or include arithmetic expressions.
${state.retryCount > 0 ? 'The previous attempt was rejected. Generate a new response from the supplied evidence. Check JSON syntax, numeric values, the schema, candidate IDs, and approval requirements before returning it. Do not repeat an invalid response.' : ''}
          `.trim()
        },
        {
          role: "user",
          content: JSON.stringify(
            {
              incident: state.incident,
              ranked_candidates:
                state.candidates
            },
            null,
            2
          )
        }
      ]));

    const candidateIds =
      getCandidateChangeIds(
        state.candidates
      );

    /*
     * The model may only select a change that
     * was present in the ranked candidate list.
     */
    if (
      analysis.probable_change_id !== null &&
      !candidateIds.has(
        analysis.probable_change_id
      )
    ) {
      throw new Error(
        "The model selected a change that was not provided"
      );
    }

    if (analysis.analysis_status !== "MANUAL_INVESTIGATION" &&
        analysis.probable_change_id !== attribution.changeId) {
      throw new Error("The model attribution is not supported by the candidate policy");
    }

    /*
     * The model must never recommend automatic
     * execution. Every action requires approval.
     */
    if (
      analysis.recommended_action.execution !==
      "HUMAN_APPROVAL_REQUIRED"
    ) {
      throw new Error(
        "The model produced an unsafe execution mode"
      );
    }

    if (
      analysis.recommended_action
        .requires_approval !== true
    ) {
      throw new Error(
        "The model produced a recommendation without human approval"
      );
    }

    return {
      analysis,
      status: "ANALYSIS_COMPLETE",
      error: null
    };
  } catch (error: unknown) {
    const retryCount =
      state.retryCount + 1;

    return {
      retryCount,

      status:
        retryCount <= state.maxRetries
          ? "RETRYING"
          : "FAILED",

      error:
        `Analysis failed: ${
          modelErrorMessage(error)
        }`
    };
  }
}
