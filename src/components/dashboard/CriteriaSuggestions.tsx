import React, { useState } from "react";
import { useCriteriaSuggestions, type CriteriaSuggestionState } from "@/components/hooks/useCriteriaSuggestions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dashboardUrl } from "@/lib/dashboard-url";
import { remainingSuggestionNames, selectedCriterionAdds } from "@/lib/criteria-suggestion-selection";
import { cn } from "@/lib/utils";

interface Props {
  decisionId: string;
  /** Names already on the decision, so a restored list drops ones that were added. */
  existingNames?: string[];
  /** State sink only: shows a state without a request. */
  initialState?: CriteriaSuggestionState;
  /** State sink only: names shown when `initialState` is `ready`. */
  initialSuggestions?: string[];
}

const SAVE_ERROR = "Could not save the criterion";
const REOPEN_KEY = "reopen-dialog";
const CRITERIA_DIALOG_ID = "dialog-criteria";

export function CriteriaSuggestions({ decisionId, existingNames = [], initialState, initialSuggestions }: Props) {
  const { state, suggestions, errorMessage, request, keepSuggestions } = useCriteriaSuggestions(
    decisionId,
    initialState,
    initialSuggestions,
    existingNames,
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);
  const loading = state === "loading";
  const preview = initialState !== undefined;

  function toggle(name: string, checked: boolean) {
    setSelected((current) => (checked ? [...current, name] : current.filter((item) => item !== name)));
  }

  async function addSelected(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview || adding) return;

    const parsed = selectedCriterionAdds(suggestions, selected, weights);
    if (!parsed.ok) {
      setAddError(parsed.message);
      return;
    }

    setAdding(true);
    setAddError("");
    const added: string[] = [];

    try {
      for (const item of parsed.items) {
        const body = new FormData();
        body.set("decision_id", decisionId);
        body.set("intent", "create");
        body.set("name", item.name);
        body.set("weight", String(item.weight));
        const response = await fetch("/api/criteria", { method: "POST", body });
        const landed = new URL(response.url);
        const error = landed.searchParams.get("error");
        if (error) {
          keepSuggestions(remainingSuggestionNames(suggestions, [...existingNames, ...added]));
          sessionStorage.setItem(REOPEN_KEY, CRITERIA_DIALOG_ID);
          window.location.assign(dashboardUrl(decisionId, error));
          return;
        }
        if (landed.pathname !== "/dashboard") {
          // eslint-disable-next-line no-console
          console.error("criteria create did not return to the dashboard", landed.pathname);
          setAddError(SAVE_ERROR);
          return;
        }
        added.push(item.name);
      }

      keepSuggestions(remainingSuggestionNames(suggestions, [...existingNames, ...added]));
      sessionStorage.setItem(REOPEN_KEY, CRITERIA_DIALOG_ID);
      window.location.assign(dashboardUrl(decisionId));
    } catch (error: unknown) {
      // eslint-disable-next-line no-console
      console.error("criteria create from suggestions failed", error);
      if (added.length > 0) {
        keepSuggestions(remainingSuggestionNames(suggestions, [...existingNames, ...added]));
        sessionStorage.setItem(REOPEN_KEY, CRITERIA_DIALOG_ID);
        window.location.assign(dashboardUrl(decisionId, SAVE_ERROR));
        return;
      }
      setAddError(SAVE_ERROR);
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" onClick={request} disabled={loading || adding}>
        Suggest criteria
      </Button>
      <p className="text-muted-foreground text-sm">
        The decision title and the current criteria names are sent to an AI model provider.
      </p>
      {loading && (
        <div className="border-border bg-background space-y-3 rounded-lg border p-3" role="status">
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <span className="border-muted-foreground/40 border-t-primary size-4 animate-spin rounded-full border-2 motion-reduce:animate-none" />
            Getting suggestions…
          </p>
          <div className="space-y-2" aria-hidden="true">
            <div className="border-border animate-pulse space-y-2 rounded-lg border p-3 motion-reduce:animate-none">
              <div className="bg-muted h-4 w-1/2 rounded-md" />
              <div className="bg-muted h-9 rounded-md" />
            </div>
            <div className="border-border animate-pulse space-y-2 rounded-lg border p-3 motion-reduce:animate-none">
              <div className="bg-muted h-4 w-2/3 rounded-md" />
              <div className="bg-muted h-9 rounded-md" />
            </div>
          </div>
        </div>
      )}
      {state === "empty" && <p className="text-muted-foreground text-sm">No new suggestions</p>}
      {state === "error" && (
        <Alert variant="destructive" className="border-destructive grid-cols-1">
          {errorMessage}
        </Alert>
      )}
      {addError && (
        <Alert variant="destructive" className="border-destructive grid-cols-1">
          {addError}
        </Alert>
      )}
      {state === "ready" && (
        <form onSubmit={addSelected} className={cn("space-y-3")}>
          <p className="text-muted-foreground text-sm">
            Select one or more names, set a weight, then add them together.
          </p>
          {suggestions.map((suggestion, index) => {
            const weightId = `suggestion-weight-${index}`;
            const checkboxId = `suggestion-select-${index}`;
            const checked = selected.includes(suggestion);
            return (
              <Card
                key={`${suggestion}-${index}`}
                className={cn(
                  "border-border bg-background gap-0 rounded-lg py-3 shadow-none",
                  checked && "border-primary shadow-glow",
                )}
              >
                <CardContent className="space-y-2 px-3">
                  <Label htmlFor={checkboxId} className="text-foreground flex-row items-center gap-2">
                    <input
                      id={checkboxId}
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => {
                        toggle(suggestion, event.target.checked);
                      }}
                      className="border-border accent-primary size-4 rounded-sm border"
                    />
                    {suggestion}
                  </Label>
                  <Label htmlFor={weightId} className="text-muted-foreground flex-col items-stretch gap-1">
                    Weight
                    <Input
                      id={weightId}
                      type="number"
                      min={1}
                      max={5}
                      value={weights[suggestion] ?? ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        setWeights((current) => ({ ...current, [suggestion]: value }));
                      }}
                      className="text-foreground"
                    />
                  </Label>
                </CardContent>
              </Card>
            );
          })}
          <Button type="submit" disabled={adding || selected.length === 0}>
            Add selected
          </Button>
        </form>
      )}
    </div>
  );
}
