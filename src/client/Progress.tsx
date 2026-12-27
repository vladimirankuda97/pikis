import { useCallback } from "react";
import type { Goals, ProgressData } from "../shared/types.ts";
import type { WinsData } from "../shared/wins.ts";
import { WinsCard } from "./Celebrate.tsx";
import { HistoryCard } from "./History.tsx";
import { num, useData } from "./lib.ts";
import { Card, Icon, Loading, Page } from "./ui.tsx";

export function ProgressScreen({ adding }: { adding: boolean }) {
  const { data, error, reload } = useData<ProgressData>("/progress");
  const goals = useData<Goals>("/goals");
  const wins = useData<WinsData>("/wins", 30).data;
  const reloadAll = useCallback(() => (void reload(), void goals.reload()), [reload, goals.reload]);
  if (!data || !goals.data) {
    return (
      <Page over="Kaip sekasi" title="Progresas">
        <Loading error={error || goals.error} retry={reloadAll} />
      </Page>
    );
  }
  return (
    <Page over="Kaip sekasi" title="Progresas">
      <HistoryCard goals={goals.data} reloadGoals={goals.reload} adding={adding} />
      {wins && <WinsCard data={wins} />}
      <Card>
        <h2 className="titled">
          <Icon name="gym" />
          Mano jėga
        </h2>
        {data.lifts.length === 0 && <p className="soft">Čia matysi, kaip auga tavo svoriai treniruotėse.</p>}
        {data.lifts.map((l) => (
          <div className="line" key={l.name}>
            <span>{l.name}</span>
            <strong>{l.best > l.first ? `${num(l.first, 2)} → ${num(l.best, 2)} kg` : `${num(l.best, 2)} kg`}</strong>
          </div>
        ))}
      </Card>
    </Page>
  );
}
