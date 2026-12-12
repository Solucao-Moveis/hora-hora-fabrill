import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import {
  fetchAreas,
  fetchMachines,
  fetchGoalsForDate,
  upsertGoal,
  fetchOvertime,
  setOvertime,
  fetchPrototypeTasks,
  createPrototypeTask,
  updatePrototypeTaskStatus,
  deletePrototypeTask,
  fetchAreaDayPeopleRange,
  fetchAreaDayItemsRange,
  fetchItems,
  type Item,
  saveAreaDayPeople,
  saveAreaDayItems,
  type AreaDayItemInput,
  type PrototypeTask,
} from "@/lib/queries";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/app/DatePicker";
import { todayIso, formatDateBR, getApontamentoSlots, getGoalTimeSlots, type TimeSlot } from "@/lib/time-slots";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Lock, Save, Plus, Trash2, CheckCircle2, XCircle, AlertCircle, Users, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { agruparPorSubsetor } from "@/lib/subsetores";
import { ItemPicker } from "@/components/app/ItemPicker";

export const Route = createFileRoute("/_app/pcp/metas")({
  component: MetasPage,
});

function MetasPage() {
  const { user, isPcp, isAdmin } = useAuth();
  const [date, setDate] = useState(todayIso());
  const qc = useQueryClient();
  // Local pending edits per machine — saved in batch by the sector button
  const [pending, setPending] = useState<Record<string, number>>({});
  const [savingArea, setSavingArea] = useState<string | null>(null);
  // QTD CLB e itens do dia, editados e salvos junto com as metas.
  // Chave "setor|estação": estação vazia = setor todo; setor por estação (Montagem) usa a estação.
  const [pendingPeople, setPendingPeople] = useState<Record<string, string>>({});
  const [pendingItems, setPendingItems] = useState<Record<string, AreaDayItemInput[]>>({});

  const areasQ = useQuery({ queryKey: ["areas"], queryFn: fetchAreas });
  const machinesQ = useQuery({
    queryKey: ["machines", "all"],
    queryFn: () => fetchMachines(),
  });
  const goalsQ = useQuery({
    queryKey: ["goals", date, "all"],
    queryFn: () => fetchGoalsForDate(date),
  });
  const overtimeQ = useQuery({
    queryKey: ["overtime", date],
    queryFn: () => fetchOvertime(date),
  });
  const peopleQ = useQuery({
    queryKey: ["area_day_people", date],
    queryFn: () => fetchAreaDayPeopleRange(date, date),
  });
  const itemsQ = useQuery({
    queryKey: ["area_day_items", date],
    queryFn: () => fetchAreaDayItemsRange(date, date),
  });
  const catalogoQ = useQuery({ queryKey: ["items"], queryFn: fetchItems });
  const extrasErro = peopleQ.isError || itemsQ.isError || catalogoQ.isError;

  // Troca de dia: descarta o que não foi salvo de pessoas/itens
  useEffect(() => {
    setPendingPeople({});
    setPendingItems({});
  }, [date]);

  const taskAreaIds = useMemo(
    () => (areasQ.data ?? []).filter((a) => a.mode === 'tasks').map((a) => a.id),
    [areasQ.data],
  );
  const protoTasksQ = useQuery({
    queryKey: ["prototype_tasks", taskAreaIds, date],
    queryFn: () => fetchPrototypeTasks(taskAreaIds, date),
    enabled: taskAreaIds.length > 0,
  });

  if (!isPcp && !isAdmin) return <div>Acesso restrito ao PCP.</div>;

  const totalMeta = (goalsQ.data ?? []).reduce((s, g) => s + g.goal, 0);
  const totalMachines = machinesQ.data?.length ?? 0;
  const filledCount = (goalsQ.data ?? []).filter((g) => g.goal > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Metas Diárias</h1>
          <p className="text-sm text-muted-foreground">
            Defina a meta de produção por máquina/posto — {formatDateBR(date)}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex h-10 items-center gap-2 rounded-md border bg-card px-3">
            <Switch
              id="overtime-switch"
              checked={!!overtimeQ.data}
              onCheckedChange={async (checked) => {
                try {
                  await setOvertime(date, checked, user!.id);
                  qc.invalidateQueries({ queryKey: ["overtime", date] });
                  toast.success(checked ? "Hora extra ativada (até 19h)" : "Hora extra desativada (até 17h)");
                } catch (e: unknown) {
                  const er = e as { message?: string };
                  toast.error(er.message ?? "Erro ao salvar");
                }
              }}
            />
            <Label htmlFor="overtime-switch" className="cursor-pointer text-xs">
              Hora extra (até 19h)
            </Label>
          </div>
          <Badge variant="outline" className="h-10 items-center px-3 text-sm">
            Total meta: <span className="ml-1 font-bold">{totalMeta}</span>
          </Badge>
          <Badge variant="outline" className="h-10 items-center px-3 text-sm">
            Preenchidas: <span className="ml-1 font-bold">{filledCount}/{totalMachines}</span>
          </Badge>
          <DatePicker value={date} onChange={setDate} />
        </div>
      </div>

      <div className="grid gap-4">
        {(areasQ.data ?? []).map((area) => {
          if (area.mode === 'tasks') {
            return (
              <PcpPrototipagemCard
                key={area.id}
                area={area}
                date={date}
                userId={user!.id}
                tasks={(protoTasksQ.data ?? []).filter((t) => t.area_id === area.id)}
                onChanged={() => qc.invalidateQueries({ queryKey: ["prototype_tasks", taskAreaIds, date] })}
              />
            );
          }

          const areaMachines = (machinesQ.data ?? []).filter((m) => m.area_id === area.id);
          const areaTotal = areaMachines.reduce((s, m) => {
            const g = goalsQ.data?.find((x) => x.machine_id === m.id);
            const pendingVal = pending[m.id];
            return s + (pendingVal ?? g?.goal ?? 0);
          }, 0);
          // Escopos de QTD CLB/itens: o setor todo, ou cada estação (setor por estação)
          const porPosto = !!area.por_posto;
          const escopos: (string | null)[] = porPosto ? areaMachines.map((m) => m.id) : [null];
          const chave = (mid: string | null) => `${area.id}|${mid ?? ""}`;
          const peopleVal = (mid: string | null) => {
            const k = chave(mid);
            if (pendingPeople[k] !== undefined) return pendingPeople[k];
            const saved = peopleQ.data?.find((p) => p.area_id === area.id && (p.machine_id ?? null) === mid);
            return saved ? String(saved.people) : "";
          };
          const itemsVal = (mid: string | null): AreaDayItemInput[] =>
            pendingItems[chave(mid)] ??
            (itemsQ.data ?? [])
              .filter((i) => i.area_id === area.id && (i.machine_id ?? null) === mid && !!i.item_id)
              .map((i) => ({ item_id: i.item_id!, start_slot: i.start_slot, end_slot: i.end_slot }));
          const totalPessoas = escopos.reduce((s, mid) => s + (Number(peopleVal(mid)) || 0), 0);
          const algumaPessoa = escopos.some((mid) => peopleVal(mid).trim() !== "");
          const areaHasPending =
            areaMachines.some((m) => pending[m.id] !== undefined) ||
            escopos.some((mid) => pendingPeople[chave(mid)] !== undefined || pendingItems[chave(mid)] !== undefined);
          const campoPessoas = (mid: string | null) => (
            <PessoasInput
              value={peopleVal(mid)}
              disabled={extrasErro}
              onChange={(v) => setPendingPeople((p) => ({ ...p, [chave(mid)]: v }))}
            />
          );
          const itensDoDia = (mid: string | null) => (
            <ItensDoDia
              date={date}
              items={itemsVal(mid)}
              catalogo={catalogoQ.data ?? []}
              onCreated={() => qc.invalidateQueries({ queryKey: ["items"] })}
              disabled={extrasErro}
              erro={extrasErro}
              onChange={(items) => setPendingItems((p) => ({ ...p, [chave(mid)]: items }))}
            />
          );
          return (
            <Card key={area.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 bg-muted/40 py-3">
                <CardTitle className="text-base">{area.name}</CardTitle>
                <div className="flex items-center gap-2">
                  {porPosto ? (
                    <span className="flex h-9 items-center gap-2 rounded-lg border bg-card px-3 text-sm">
                      <Users className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        QTD CLB total
                      </span>
                      <span className="font-bold tabular-nums">{algumaPessoa ? totalPessoas : "–"}</span>
                    </span>
                  ) : (
                    campoPessoas(null)
                  )}
                  <Badge variant="secondary">Total: {areaTotal}</Badge>
                </div>
              </CardHeader>
              <CardContent
                className={cn(
                  "grid grid-cols-1 gap-3 pt-4",
                  porPosto ? "lg:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3",
                )}
              >
                {!porPosto && itensDoDia(null)}
                {agruparPorSubsetor(areaMachines).map((grupo) => (
                <Fragment key={grupo.subsetor ?? "geral"}>
                {grupo.subsetor && (
                  <div className="col-span-full flex items-center justify-between border-b pb-1 pt-2">
                    <h3 className="text-sm font-semibold">{grupo.subsetor}</h3>
                    <Badge variant="outline">
                      Total:{" "}
                      {grupo.machines.reduce(
                        (s, m) =>
                          s + (pending[m.id] ?? goalsQ.data?.find((x) => x.machine_id === m.id)?.goal ?? 0),
                        0,
                      )}
                    </Badge>
                  </div>
                )}
                {grupo.machines.map((m) => {
                  const g = goalsQ.data?.find((x) => x.machine_id === m.id);
                  const hasSavedGoal = !!g && g.goal > 0;
                  const locked = hasSavedGoal && !isAdmin;
                  return (
                    <GoalInput
                      key={m.id}
                      machineName={m.name}
                      goal={g?.goal ?? 0}
                      pendingValue={pending[m.id]}
                      locked={locked}
                      onChange={(val) =>
                        setPending((p) => ({ ...p, [m.id]: val }))
                      }
                      pessoas={porPosto ? campoPessoas(m.id) : undefined}
                    >
                      {porPosto && itensDoDia(m.id)}
                    </GoalInput>
                  );
                })}
                </Fragment>
                ))}
                <div className="col-span-full flex justify-end pt-2">
                  <Button
                    size="sm"
                    disabled={!areaHasPending || savingArea === area.id}
                    onClick={async () => {
                      setSavingArea(area.id);
                      try {
                        const toSave = areaMachines
                          .map((m) => ({ id: m.id, val: pending[m.id] }))
                          .filter((x) => x.val !== undefined);
                        const pessoasPend = escopos.filter((mid) => pendingPeople[chave(mid)] !== undefined);
                        const itensPend = escopos.filter((mid) => pendingItems[chave(mid)] !== undefined);
                        const nomeEscopo = (mid: string | null) =>
                          mid ? areaMachines.find((m) => m.id === mid)?.name ?? "" : area.name;
                        const pessoasNum = new Map<string | null, number | null>();
                        for (const mid of pessoasPend) {
                          const raw = pendingPeople[chave(mid)].trim();
                          const n = raw === "" ? null : Math.round(Number(raw));
                          if (n !== null && (Number.isNaN(n) || n < 0)) throw new Error(`QTD CLB inválida em ${nomeEscopo(mid)}`);
                          pessoasNum.set(mid, n);
                        }
                        for (const mid of itensPend) {
                          const lista = pendingItems[chave(mid)];
                          if (lista.some((i) => !i.item_id)) {
                            throw new Error(`${nomeEscopo(mid)}: escolha o item em todas as linhas (ou remova a linha vazia).`);
                          }
                          if (sobreposicao(lista)) {
                            throw new Error(`${nomeEscopo(mid)}: dois itens estão no mesmo horário. Ajuste antes de salvar.`);
                          }
                        }
                        for (const item of toSave) {
                          await upsertGoal(item.id, date, item.val!, user!.id);
                        }
                        for (const mid of pessoasPend) {
                          await saveAreaDayPeople(area.id, date, mid, pessoasNum.get(mid) ?? null);
                        }
                        for (const mid of itensPend) {
                          await saveAreaDayItems(area.id, date, mid, pendingItems[chave(mid)]);
                        }
                        setPendingPeople((p) => {
                          const next = { ...p };
                          for (const mid of escopos) delete next[chave(mid)];
                          return next;
                        });
                        setPendingItems((p) => {
                          const next = { ...p };
                          for (const mid of escopos) delete next[chave(mid)];
                          return next;
                        });
                        await Promise.all([
                          qc.invalidateQueries({ queryKey: ["area_day_people", date] }),
                          qc.invalidateQueries({ queryKey: ["area_day_items", date] }),
                        ]);
                        setPending((p) => {
                          const next = { ...p };
                          for (const item of toSave) delete next[item.id];
                          return next;
                        });
                        await qc.invalidateQueries({ queryKey: ["goals", date, "all"] });
                        toast.success(`Metas de ${area.name} salvas`);
                      } catch (e: unknown) {
                        const er = e as { message?: string };
                        toast.error(er.message ?? "Erro ao salvar metas");
                      } finally {
                        setSavingArea(null);
                      }
                    }}
                  >
                    <Save className="h-4 w-4" />
                    {savingArea === area.id ? "Salvando..." : `Salvar ${area.name}`}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Itens do dia do setor (nome + das X até Y horas)
// ──────────────────────────────────────────────────────────

/** Algum item cruza o horário de outro? */
function sobreposicao(items: AreaDayItemInput[]): boolean {
  const v = items.filter((i) => i.item_id);
  return v.some((a, i) => v.some((b, j) => i < j && a.start_slot <= b.end_slot && b.start_slot <= a.end_slot));
}

/**
 * Linha nova sem cruzar com as outras: usa as horas livres do expediente normal
 * (primeiro as que vêm depois do último item, senão o primeiro buraco).
 * Se o expediente já está todo ocupado, a linha de mais de 1 hora que termina
 * por último cede a sua última hora para a nova.
 */
function novaLinha(items: AreaDayItemInput[], slots: TimeSlot[], ultimoNormal: number): AreaDayItemInput[] {
  const ocupado = (idx: number) => items.some((i) => idx >= i.start_slot && idx <= i.end_slot);
  const fimUltimo = items.length ? Math.max(...items.map((i) => i.end_slot)) : -1;
  const livres = slots.map((s) => s.index).filter((idx) => idx <= ultimoNormal && !ocupado(idx));
  const inicio = livres.find((idx) => idx > fimUltimo) ?? livres[0];
  if (inicio !== undefined) {
    let fim = inicio;
    while (livres.includes(fim + 1)) fim++;
    return [...items, { item_id: "", start_slot: inicio, end_slot: fim }];
  }
  // dia todo ocupado: a linha de mais de 1 hora que termina por último cede a última hora
  let k = -1;
  items.forEach((it, j) => {
    if (it.end_slot > it.start_slot && (k < 0 || it.end_slot > items[k].end_slot)) k = j;
  });
  const ult = items[k];
  if (ult) {
    const encolhida = items.map((it, j) => (j === k ? { ...it, end_slot: it.end_slot - 1 } : it));
    return [...encolhida, { item_id: "", start_slot: ult.end_slot, end_slot: ult.end_slot }];
  }
  return [...items, { item_id: "", start_slot: fimUltimo, end_slot: fimUltimo }];
}

function ItensDoDia({
  date,
  items,
  catalogo,
  onCreated,
  disabled,
  erro,
  onChange,
}: {
  date: string;
  items: AreaDayItemInput[];
  catalogo: Item[];
  onCreated: (item: Item) => void;
  disabled: boolean;
  erro: boolean;
  onChange: (items: AreaDayItemInput[]) => void;
}) {
  const slots: TimeSlot[] = getApontamentoSlots(date);
  const ultimoNormal = getGoalTimeSlots(false, date).at(-1)?.index ?? slots.at(-1)!.index;
  const cruzados = new Set<number>();
  items.forEach((a, i) =>
    items.forEach((b, j) => {
      if (i !== j && a.item_id && b.item_id && a.start_slot <= b.end_slot && b.start_slot <= a.end_slot) {
        cruzados.add(i);
        cruzados.add(j);
      }
    }),
  );
  const set = (i: number, patch: Partial<AreaDayItemInput>) =>
    onChange(items.map((it, k) => (k === i ? { ...it, ...patch } : it)));

  return (
    <div className="col-span-full space-y-2 rounded-lg border border-dashed bg-muted/20 p-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Itens do dia</span>
        {erro && <span className="text-[11px] text-destructive">Indisponível: falta rodar o SQL do cadastro de itens.</span>}
      </div>
      {items.map((it, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <ItemPicker
            items={catalogo}
            value={it.item_id || null}
            disabled={disabled}
            invalid={cruzados.has(i)}
            onChange={(id) => set(i, { item_id: id })}
            onCreated={onCreated}
          />
          <span className="text-xs text-muted-foreground">das</span>
          <SlotSelect
            slots={slots}
            value={it.start_slot}
            disabled={disabled}
            onChange={(v) => set(i, { start_slot: v, end_slot: Math.max(v, it.end_slot) })}
          />
          <span className="text-xs text-muted-foreground">até</span>
          <SlotSelect
            slots={slots.filter((s) => s.index >= it.start_slot)}
            value={it.end_slot}
            disabled={disabled}
            onChange={(v) => set(i, { end_slot: v })}
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-9 w-9 text-muted-foreground hover:text-destructive"
            disabled={disabled}
            onClick={() => onChange(items.filter((_, k) => k !== i))}
            aria-label="Remover item"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      {cruzados.size > 0 && (
        <p className="text-xs text-destructive">Dois itens estão no mesmo horário. Ajuste as horas.</p>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-8 bg-card"
        disabled={disabled}
        onClick={() => {
          onChange(novaLinha(items, slots, ultimoNormal));
        }}
      >
        <Plus className="h-3.5 w-3.5" /> Adicionar item
      </Button>
    </div>
  );
}

function SlotSelect({
  slots,
  value,
  disabled,
  onChange,
}: {
  slots: TimeSlot[];
  value: number;
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-9 rounded-md border bg-card px-2 text-sm font-medium"
    >
      {slots.map((s) => (
        <option key={s.index} value={s.index}>
          {s.label}
        </option>
      ))}
    </select>
  );
}

// ──────────────────────────────────────────────────────────
// PCP: visualização/adição de tarefas da Prototipagem (tasklist do dia)
// ──────────────────────────────────────────────────────────

function PcpPrototipagemCard({
  area,
  date,
  userId,
  tasks,
  onChanged,
}: {
  area: { id: string; name: string };
  date: string;
  userId: string;
  tasks: PrototypeTask[];
  onChanged: () => void;
}) {
  const [newDesc, setNewDesc] = useState("");
  const [adding, setAdding] = useState(false);

  const feitas = tasks.filter((t) => t.status === 'feito').length;
  const incompletas = tasks.filter((t) => t.status === 'incompleto').length;
  const naoFeitas = tasks.filter((t) => t.status === 'nao_feito').length;

  const add = async () => {
    if (!newDesc.trim()) return;
    setAdding(true);
    try {
      await createPrototypeTask(area.id, date, newDesc, userId);
      setNewDesc("");
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao adicionar tarefa");
    } finally {
      setAdding(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 bg-muted/40 py-3">
        <CardTitle className="text-base">{area.name}</CardTitle>
        <div className="flex gap-2">
          <Badge variant="secondary">{feitas}/{tasks.length} feitas</Badge>
          {incompletas > 0 && <Badge className="bg-warning text-warning-foreground">{incompletas} incompletas</Badge>}
          {naoFeitas > 0 && <Badge variant="destructive">{naoFeitas} não feitas</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-1 pt-4">
        {tasks.map((task) => (
          <PcpProtoTaskRow key={task.id} task={task} userId={userId} onChanged={onChanged} />
        ))}
        <div className="flex gap-2 pt-1">
          <Input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Adicionar tarefa do dia..."
            className="h-8 text-sm"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 shrink-0"
            disabled={adding || !newDesc.trim()}
            onClick={add}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function PcpProtoTaskRow({
  task,
  userId,
  onChanged,
}: {
  task: PrototypeTask;
  userId: string;
  onChanged: () => void;
}) {
  const statusIcon = {
    nao_feito: <XCircle className="h-3.5 w-3.5 text-destructive" />,
    incompleto: <AlertCircle className="h-3.5 w-3.5 text-warning" />,
    feito: <CheckCircle2 className="h-3.5 w-3.5 text-success" />,
  }[task.status];

  const statusLabel = { nao_feito: "Não feito", incompleto: "Incompleto", feito: "Feito" }[task.status];

  const remove = async () => {
    if (!confirm(`Remover "${task.description}"?`)) return;
    try {
      await deletePrototypeTask(task.id);
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao remover");
    }
  };

  return (
    <div className="flex items-start gap-2 rounded border bg-card px-2 py-1">
      <span className="mt-0.5 shrink-0" title={statusLabel}>{statusIcon}</span>
      <div className="flex-1 min-w-0">
        <p className="text-xs">{task.description}</p>
        {task.status === 'incompleto' && task.observation && (
          <p className="text-[11px] text-muted-foreground mt-0.5">{task.observation}</p>
        )}
      </div>
      <button
        type="button"
        onClick={remove}
        className="shrink-0 text-muted-foreground hover:text-destructive"
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

function GoalInput({
  machineName,
  goal,
  pendingValue,
  locked,
  onChange,
  pessoas,
  children,
}: {
  machineName: string;
  goal: number;
  pendingValue: number | undefined;
  locked: boolean;
  onChange: (v: number) => void;
  /** Campo QTD CLB da estação (setor por estação). */
  pessoas?: ReactNode;
  /** Itens do dia da estação (setor por estação). */
  children?: ReactNode;
}) {
  const displayVal = pendingValue !== undefined ? String(pendingValue) : String(goal);
  const [val, setVal] = useState<string>(displayVal);
  useEffect(() => setVal(displayVal), [displayVal]);

  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-medium">{machineName}</div>
        {locked && (
          <span className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
            <Lock className="h-3 w-3" /> bloqueada
          </span>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className="text-xs uppercase tracking-wide text-muted-foreground">Meta</span>
        <Input
          type="number"
          min={0}
          inputMode="numeric"
          value={val}
          disabled={locked}
          onChange={(e) => {
            setVal(e.target.value);
            const num = Number(e.target.value);
            if (!Number.isNaN(num) && num >= 0) onChange(num);
          }}
          className="h-10 text-center font-bold"
        />
        {pessoas}
      </div>
      {locked && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Somente um administrador pode alterar uma meta já salva.
        </p>
      )}
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}

/** Campo QTD CLB (quantas pessoas trabalharam). Vazio = não informado. */
function PessoasInput({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex h-10 shrink-0 items-center gap-2 rounded-lg border bg-card pl-3 pr-1">
      <Users className="h-3.5 w-3.5 text-muted-foreground" />
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">QTD CLB</span>
      <Input
        type="number"
        min={0}
        inputMode="numeric"
        value={value}
        disabled={disabled}
        placeholder="–"
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-16 border-0 bg-muted/60 px-1 text-center font-bold shadow-none focus-visible:ring-1"
      />
    </label>
  );
}