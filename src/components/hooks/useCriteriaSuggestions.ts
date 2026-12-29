import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import {
  parseStoredSuggestions,
  remainingSuggestionNames,
  suggestionStorageKey,
} from "@/lib/criteria-suggestion-selection";

export type CriteriaSuggestionState = "idle" | "loading" | "ready" | "empty" | "error";

const GENERIC_ERROR = "Could not get suggestions";

function messageFor(code: unknown): string {
  if (code === "criteria_full") return "You can add at most 20 criteria";
  if (code === "no_decision") return "Create a decision first";
  if (code === "not_configured") return "Suggestions are not configured";
  if (code === "unavailable") return "Could not get suggestions";
  return GENERIC_ERROR;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return null;
  return value;
}

function readStored(decisionId: string, existingNames: string[]): string[] {
  return remainingSuggestionNames(
    parseStoredSuggestions(sessionStorage.getItem(suggestionStorageKey(decisionId))),
    existingNames,
  );
}

function writeStored(decisionId: string, names: string[]) {
  const key = suggestionStorageKey(decisionId);
  if (names.length === 0) {
    sessionStorage.removeItem(key);
    return;
  }
  sessionStorage.setItem(key, JSON.stringify(names));
}

function unsubscribeFromStorage() {
  return undefined;
}

function subscribeToStorage() {
  return unsubscribeFromStorage;
}

/**
 * Request state for criteria suggestions. `request()` posts the current decision id.
 * A second call while loading is ignored. Preview props freeze the state for the state sink.
 * Generated names stay in sessionStorage for this tab so a reload after adding one criterion
 * can show the unused suggestions again.
 */
export function useCriteriaSuggestions(
  decisionId: string,
  initialState?: CriteriaSuggestionState,
  initialSuggestions?: string[],
  existingNames: string[] = [],
) {
  const storedJson = useSyncExternalStore(
    subscribeToStorage,
    () => (initialState !== undefined ? "[]" : JSON.stringify(readStored(decisionId, existingNames))),
    () => "[]",
  );
  const restored = parseStoredSuggestions(storedJson);
  const [liveState, setLiveState] = useState<CriteriaSuggestionState | null>(initialState ?? null);
  const [liveSuggestions, setLiveSuggestions] = useState<string[] | null>(
    initialState === "ready" ? (initialSuggestions ?? []) : null,
  );
  const [errorMessage, setErrorMessage] = useState(initialState === "error" ? GENERIC_ERROR : "");
  const loadingRef = useRef(initialState === "loading");

  const suggestions = liveSuggestions ?? restored;
  const state = liveState ?? (restored.length > 0 ? "ready" : "idle");

  const keepSuggestions = useCallback(
    (names: string[]) => {
      if (initialState !== undefined) return;
      const remaining = remainingSuggestionNames(names, existingNames);
      writeStored(decisionId, remaining);
      setLiveSuggestions(remaining);
      setLiveState(remaining.length === 0 ? "idle" : "ready");
    },
    [decisionId, existingNames, initialState],
  );

  const request = useCallback(async () => {
    if (initialState !== undefined) return;
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLiveState("loading");
    setErrorMessage("");
    setLiveSuggestions([]);

    try {
      const body = new FormData();
      body.set("decision_id", decisionId);
      const response = await fetch("/api/criteria-suggestions", { method: "POST", body });

      let payload: unknown;
      try {
        payload = (await response.json()) as unknown;
      } catch (error: unknown) {
        // The body can echo provider text. Keep the log to the parse failure itself.
        // eslint-disable-next-line no-console
        console.error("criteria suggestions response was not JSON", error);
        setLiveState("error");
        setErrorMessage(GENERIC_ERROR);
        return;
      }

      if (response.ok) {
        const names = isRecord(payload) ? stringList(payload.suggestions) : null;
        if (names === null) {
          setLiveState("error");
          setErrorMessage(GENERIC_ERROR);
          return;
        }
        const remaining = remainingSuggestionNames(names, existingNames);
        if (remaining.length === 0) {
          writeStored(decisionId, []);
          setLiveSuggestions([]);
          setLiveState("empty");
          return;
        }
        writeStored(decisionId, remaining);
        setLiveSuggestions(remaining);
        setLiveState("ready");
        return;
      }

      const code = isRecord(payload) ? payload.error : undefined;
      setLiveState("error");
      setErrorMessage(messageFor(code));
    } catch (error: unknown) {
      // eslint-disable-next-line no-console
      console.error("criteria suggestions request failed", error);
      setLiveState("error");
      setErrorMessage(GENERIC_ERROR);
    } finally {
      loadingRef.current = false;
    }
  }, [decisionId, existingNames, initialState]);

  return { state, suggestions, errorMessage, request, keepSuggestions };
}
