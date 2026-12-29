import { useCriteriaSuggestions, type CriteriaSuggestionState } from "@/components/hooks/useCriteriaSuggestions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface Props {
  decisionId: string;
  /** State sink only: shows a state without a request. */
  initialState?: CriteriaSuggestionState;
  /** State sink only: names shown when `initialState` is `ready`. */
  initialSuggestions?: string[];
}

export function CriteriaSuggestions({ decisionId, initialState, initialSuggestions }: Props) {
  const { state, suggestions, errorMessage, request } = useCriteriaSuggestions(
    decisionId,
    initialState,
    initialSuggestions,
  );
  const loading = state === "loading";

  return (
    <div className="space-y-2">
      <Button type="button" onClick={request} disabled={loading}>
        Suggest criteria
      </Button>
      <p className="text-muted-foreground text-sm">
        The decision title and the current criteria names are sent to an AI model provider.
      </p>
      {loading && (
        <p className="text-muted-foreground text-sm" role="status">
          Getting suggestions…
        </p>
      )}
      {state === "empty" && <p className="text-muted-foreground text-sm">No new suggestions</p>}
      {state === "error" && (
        <Alert variant="destructive" className="border-destructive grid-cols-1">
          {errorMessage}
        </Alert>
      )}
      {state === "ready" &&
        suggestions.map((suggestion, index) => {
          const weightId = `suggestion-weight-${index}`;
          return (
            <form key={`${suggestion}-${index}`} method="POST" action="/api/criteria" className={cn("space-y-2")}>
              <input type="hidden" name="decision_id" value={decisionId} />
              <input type="hidden" name="intent" value="create" />
              <input type="hidden" name="name" value={suggestion} />
              <p className="text-foreground text-sm font-medium">{suggestion}</p>
              <Label htmlFor={weightId} className="text-muted-foreground flex-col items-stretch gap-1">
                Weight
                <Input id={weightId} type="number" name="weight" min={1} max={5} required className="text-foreground" />
              </Label>
              <Button type="submit" aria-label={`Add ${suggestion}`}>
                Add
              </Button>
            </form>
          );
        })}
    </div>
  );
}
