import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import {
  fetchMachines,
  fetchGoalsForDate,
  fetchOperatorsForDate,
  fetchEntriesForDate,
  fetchJustificationsForDate,
  fetchOvertime,
  setOperatorsForDate,
  upsertEntry,
  deleteEntry,
  upsertJustification,
  fetchCollaborators,
  createCollaborator,
  updateCollaborator,
  deleteCollaborator,
  fetchPrototypeTasks,
  createPrototypeTask,
  updatePrototypeTaskStatus,
  deletePrototypeTask,
  fetchAreas,
  fetchPlanoRange,
  fetchCorridasRange,
  fetchItems,
  type Corrida,
  type Collaborator,
  type Machine,
  type PrototypeTask,
} from "@/lib/queries";
import { todayIso, formatDateBR, getApontamentoSlots, effectiveDayGoal } from "@/lib/time-slots";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/app/DatePicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Trash2, Plus, UserMinus, UserCheck, CheckCircle2, XCircle, AlertCircle, X } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CollaboratorMultiSelect } from "@/components/app/CollaboratorMultiSelect";
import { ContagemAviso } from "@/components/app/ContagemAviso";
import { fetchContagemStatus } from "@/lib/contagem.functions";
import type { AreaRef } from "@/lib/auth-context";
import { agruparPorSubsetor, filtroEmUso } from "@/lib/subsetores";
import { ItemDaMaquina, type PlanoDaMaquina } from "@/components/app/ItemDaMaquina";
import { addDays, dividirHora } from "@/lib/produtividade";

export const Route = createFileRoute("/_app/lider/")({
  component: LiderPage,
});

function LiderPage() {
  const { user, areas, isLider } = useAuth();
  const [date, setDate] = useState(todayIso());
  // Subsetores em que o líder pediu pra ver também as operações sem meta
  const [mostrarSemMeta, setMostrarSemMeta] = useState<Record<string, boolean>>({});
  const qc = useQueryClient();
  const areaIds = useMemo(() => areas.map((a) => a.id), [areas]);

  const machinesQ = useQuery({
    queryKey: ["machines", areaIds],
    queryFn: () => fetchMachines(areaIds),
    enabled: areaIds.length > 0,
  });
  const machineIds = useMemo(() => (machinesQ.data ?? []).map((m) => m.id), [machinesQ.data]);

  const goalsQ = useQuery({
    queryKey: ["goals", date, machineIds],
    queryFn: () => fetchGoalsForDate(date, machineIds),
    enabled: machineIds.length > 0,
  });
  const operatorsQ = useQuery({
    queryKey: ["operators", date, machineIds],
    queryFn: () => fetchOperatorsForDate(date, machineIds),
    enabled: machineIds.length > 0,
  });
  const entriesQ = useQuery({
    queryKey: ["entries", date, machineIds],
    queryFn: () => fetchEntriesForDate(date, machineIds),
    enabled: machineIds.length > 0,
    // Horas da contagem automática do CODI chegam sozinhas
    refetchInterval: 30_000,
  });
  const codiIds = useMemo(
    () => (machinesQ.data ?? []).map((m) => m.codi_maquina_id).filter((x): x is number => x != null),
    [machinesQ.data],
  );
  const contagemQ = useQuery({
    queryKey: ["contagem", codiIds],
    queryFn: () => fetchContagemStatus({ data: { codiIds } }),
    enabled: codiIds.length > 0,
    refetchInterval: 30_000,
  });
  const justifQ = useQuery({
    queryKey: ["justifications", date, machineIds],
    queryFn: () => fetchJustificationsForDate(date, machineIds),
    enabled: machineIds.length > 0,
  });
  const overtimeQ = useQuery({
    queryKey: ["overtime", date],
    queryFn: () => fetchOvertime(date),
  });
  const collaboratorsQ = useQuery({
    queryKey: ["collaborators", areaIds],
    queryFn: () => fetchCollaborators(areaIds),
    enabled: areaIds.length > 0,
  });

  const taskAreaIds = useMemo(() => areas.filter((a) => a.mode === 'tasks').map((a) => a.id), [areas]);
  const protoTasksQ = useQuery({
    queryKey: ["prototype_tasks", taskAreaIds, date],
    queryFn: () => fetchPrototypeTasks(taskAreaIds, date),
    enabled: taskAreaIds.length > 0,
  });

  // Itens: plano do PCP no dia + itens que o líder iniciou (com 7 dias antes, para o "continuar")
  const areasInfoQ = useQuery({ queryKey: ["areas"], queryFn: fetchAreas });
  const planoQ = useQuery({
    queryKey: ["plano_itens", date],
    queryFn: () => fetchPlanoRange(date, date),
  });
  const corridasQ = useQuery({
    queryKey: ["item_corridas", date, machineIds],
    queryFn: () => fetchCorridasRange(addDays(date, -7), date, machineIds),
    enabled: machineIds.length > 0,
  });
  const catalogoQ = useQuery({ queryKey: ["items"], queryFn: fetchItems });
  // falta o SQL do plano/itens: a tela continua funcionando sem a parte de itens
  const itensOk = planoQ.isSuccess && corridasQ.isSuccess && catalogoQ.isSuccess;

  /** Peças de cada item hoje, por máquina (a hora da troca é dividida). */
  const feitoPorMaquina = useMemo(() => {
    const out = new Map<string, Map<string, number>>();
    const corr = (corridasQ.data ?? []).filter((c) => c.day === date);
    for (const e of entriesQ.data ?? []) {
      const partes = dividirHora(corr.filter((c) => c.machine_id === e.machine_id), e.hour_slot, e.quantity);
      for (const p of partes) {
        const m = out.get(e.machine_id) ?? new Map<string, number>();
        m.set(p.corrida.item_id, (m.get(p.corrida.item_id) ?? 0) + p.qtd);
        out.set(e.machine_id, m);
      }
    }
    return out;
  }, [corridasQ.data, entriesQ.data, date]);

  const overtime = !!overtimeQ.data;

  if (!isLider) {
    return (
      <div className="text-muted-foreground">Você não tem permissão de líder.</div>
    );
  }
  if (areas.length === 0) {
    return (
      <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
        Nenhuma área atribuída ao seu usuário. Solicite ao PCP para vincular sua área.
      </div>
    );
  }

  const machines = machinesQ.data ?? [];
  const activeCollabs = (collaboratorsQ.data ?? []).filter((c) => c.active);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Apontamento Horário</h1>
          <p className="text-sm text-muted-foreground">
            {areas.map((a) => a.name).join(" · ")} — {formatDateBR(date)}
          </p>
        </div>
        <DatePicker value={date} onChange={setDate} />
      </div>

      {date === todayIso() && <ContagemAviso status={contagemQ.data} />}

      <CollaboratorsCard
        areas={areas}
        collaborators={collaboratorsQ.data ?? []}
        onChanged={() => qc.invalidateQueries({ queryKey: ["collaborators", areaIds] })}
      />

      <div className="grid gap-4">
        {areas.map((area) => {
          if (area.mode === 'tasks') {
            return (
              <PrototipagemAreaCard
                key={area.id}
                area={area}
                date={date}
                userId={user!.id}
                tasks={(protoTasksQ.data ?? []).filter((t) => t.area_id === area.id)}
                onChanged={() => qc.invalidateQueries({ queryKey: ["prototype_tasks", taskAreaIds, date] })}
              />
            );
          }

          const areaMachines = machines.filter((m) => m.area_id === area.id);
          if (!areaMachines.length) return null;
          const areaOptions = activeCollabs
            .filter((c) => c.area_id === area.id)
            .map((c) => c.name);
          const porPosto = !!areasInfoQ.data?.find((a) => a.id === area.id)?.por_posto;
          /** Plano que vale para a máquina: o da estação (setor por estação) ou o do setor. */
          const planoDe = (m: Machine): PlanoDaMaquina[] => {
            const linhas = (planoQ.data ?? []).filter(
              (p) => p.area_id === area.id && (porPosto ? p.machine_id === m.id : !p.machine_id),
            );
            // feito: só a estação (por estação) ou o setor todo (plano do setor)
            const maquinas = porPosto ? [m.id] : areaMachines.map((x) => x.id);
            return linhas.map((p) => ({
              item_id: p.item_id,
              quantidade: p.quantidade,
              feito: maquinas.reduce((s, id) => s + (feitoPorMaquina.get(id)?.get(p.item_id) ?? 0), 0),
            }));
          };
          return (
            <div key={area.id} className="space-y-3">
              <h2 className="text-lg font-semibold">{area.name}</h2>
              {agruparPorSubsetor(areaMachines).map((grupo) => {
              const chave = `${area.id}|${grupo.subsetor ?? ""}`;
              const emUso = grupo.machines.filter(filtroEmUso(goalsQ.data ?? [], entriesQ.data ?? []));
              const semMeta = grupo.machines.length - emUso.length;
              const visiveis = mostrarSemMeta[chave] ? grupo.machines : emUso;
              return (
              <div key={chave} className="space-y-3">
              {grupo.subsetor && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-1">
                  <h3 className="text-base font-semibold text-primary">{grupo.subsetor}</h3>
                  {semMeta > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setMostrarSemMeta((p) => ({ ...p, [chave]: !p[chave] }))}
                    >
                      {mostrarSemMeta[chave] ? "Ocultar operações sem meta" : `Mostrar operações sem meta (${semMeta})`}
                    </Button>
                  )}
                </div>
              )}
              {grupo.subsetor && visiveis.length === 0 && (
                <p className="text-sm text-muted-foreground">Nenhuma operação com meta neste dia.</p>
              )}
              <div className="grid gap-4">
                {visiveis.map((m) => {
                  const myOps = (operatorsQ.data ?? [])
                    .filter((o) => o.machine_id === m.id)
                    .map((o) => (o.operator_name ?? "").trim())
                    .filter((n) => n.length > 0);
                  // Com subsetor, cada cartão é uma operação: a mesma pessoa pode fazer várias
                  const takenByOther = (m.subsetor ? [] : (operatorsQ.data ?? []))
                    .filter((o) => o.machine_id !== m.id)
                    .map((o) => (o.operator_name ?? "").trim())
                    .filter((n) => n.length > 0 && !myOps.includes(n));
                  const corridasHoje = (corridasQ.data ?? []).filter((c) => c.machine_id === m.id && c.day === date);
                  const anteriorAberta =
                    [...(corridasQ.data ?? [])]
                      .reverse()
                      .find((c) => c.machine_id === m.id && c.day < date && c.end_slot === null) ?? null;
                  return (
                    <MachineCard
                      key={m.id}
                      corridas={corridasHoje}
                      itemNome={(id) => catalogoQ.data?.find((c) => c.id === id)?.code ?? "?"}
                      itemBox={
                        itensOk ? (
                          <ItemDaMaquina
                            machineId={m.id}
                            date={date}
                            corridas={corridasHoje}
                            anteriorAberta={anteriorAberta}
                            plano={planoDe(m)}
                            catalogo={catalogoQ.data ?? []}
                            onChanged={() => qc.invalidateQueries({ queryKey: ["item_corridas", date, machineIds] })}
                          />
                        ) : null
                      }
                      machine={m}
                      date={date}
                      userId={user!.id}
                      goal={effectiveDayGoal(
                        goalsQ.data?.find((g) => g.machine_id === m.id)?.goal ?? 0,
                        overtime,
                        date,
                      )}
                      collaboratorOptions={areaOptions}
                      operators={myOps}
                      takenByOther={takenByOther}
                      entries={(entriesQ.data ?? []).filter((e) => e.machine_id === m.id)}
                      justification={
                        justifQ.data?.find((j) => j.machine_id === m.id)?.justification ?? ""
                      }
                      onChanged={() => {
                        qc.invalidateQueries({ queryKey: ["entries", date, machineIds] });
                        qc.invalidateQueries({ queryKey: ["operators", date, machineIds] });
                        qc.invalidateQueries({ queryKey: ["justifications", date, machineIds] });
                      }}
                    />
                  );
                })}
              </div>
              </div>
              );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Prototipagem: tasklist do dia
// ──────────────────────────────────────────────────────────

function PrototipagemAreaCard({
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
  const total = tasks.length;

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
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold">{area.name}</h2>
        <span className="text-xs text-muted-foreground">
          {feitas}/{total} feitas{incompletas > 0 ? ` · ${incompletas} incompletas` : ""}
        </span>
      </div>
      <Card className={cn("overflow-hidden", tasks.length === 0 && "border-dashed opacity-70")}>
        <CardContent className="space-y-2 pt-4">
          {tasks.map((task) => (
            <PrototipagemTaskRow
              key={task.id}
              task={task}
              userId={userId}
              onChanged={onChanged}
            />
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
    </div>
  );
}

function PrototipagemTaskRow({
  task,
  userId,
  onChanged,
}: {
  task: PrototypeTask;
  userId: string;
  onChanged: () => void;
}) {
  const [obs, setObs] = useState(task.observation ?? "");
  const [savingObs, setSavingObs] = useState(false);

  useEffect(() => setObs(task.observation ?? ""), [task.observation]);

  const setStatus = async (status: 'nao_feito' | 'incompleto' | 'feito') => {
    try {
      await updatePrototypeTaskStatus(task.id, status, status === 'incompleto' ? obs : null, userId);
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao atualizar status");
    }
  };

  const saveObs = async () => {
    if (task.status !== 'incompleto') return;
    if (obs.trim() === (task.observation ?? "").trim()) return;
    setSavingObs(true);
    try {
      await updatePrototypeTaskStatus(task.id, 'incompleto', obs, userId);
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao salvar observação");
    } finally {
      setSavingObs(false);
    }
  };

  const remove = async () => {
    if (!confirm(`Remover "${task.description}"?`)) return;
    try {
      await deletePrototypeTask(task.id);
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao remover tarefa");
    }
  };

  const statusColor = {
    nao_feito: "border-l-destructive",
    incompleto: "border-l-warning",
    feito: "border-l-success",
  }[task.status];

  return (
    <div className={cn("rounded-lg border border-l-4 bg-card p-2 space-y-1.5", statusColor)}>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-sm">{task.description}</span>
        <div className="flex gap-1 shrink-0">
          <button
            type="button"
            title="Não feito"
            onClick={() => setStatus('nao_feito')}
            className={cn(
              "rounded p-1 transition-colors",
              task.status === 'nao_feito'
                ? "bg-destructive text-destructive-foreground"
                : "text-muted-foreground hover:text-destructive",
            )}
          >
            <XCircle className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Incompleto"
            onClick={() => setStatus('incompleto')}
            className={cn(
              "rounded p-1 transition-colors",
              task.status === 'incompleto'
                ? "bg-warning text-warning-foreground"
                : "text-muted-foreground hover:text-warning",
            )}
          >
            <AlertCircle className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Feito"
            onClick={() => setStatus('feito')}
            className={cn(
              "rounded p-1 transition-colors",
              task.status === 'feito'
                ? "bg-success text-success-foreground"
                : "text-muted-foreground hover:text-success",
            )}
          >
            <CheckCircle2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Remover"
            onClick={remove}
            className="rounded p-1 text-muted-foreground transition-colors hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {task.status === 'incompleto' && (
        <Textarea
          value={obs}
          onChange={(e) => setObs(e.target.value)}
          onBlur={saveObs}
          placeholder="Por que ficou incompleto?"
          rows={2}
          className={cn("resize-none text-xs", savingObs && "opacity-60")}
        />
      )}
    </div>
  );
}

function CollaboratorsCard({
  areas,
  collaborators,
  onChanged,
}: {
  areas: AreaRef[];
  collaborators: Collaborator[];
  onChanged: () => void;
}) {
  const [newName, setNewName] = useState("");
  const [newArea, setNewArea] = useState<string>(areas[0]?.id ?? "");
  useEffect(() => {
    if (!newArea && areas[0]) setNewArea(areas[0].id);
  }, [areas, newArea]);

  const add = async () => {
    if (!newName.trim() || !newArea) return;
    try {
      await createCollaborator(newArea, newName);
      setNewName("");
      toast.success("Colaborador cadastrado");
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao cadastrar colaborador");
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Colaboradores da minha área</CardTitle>
        <p className="text-xs text-muted-foreground">
          Cadastre aqui os colaboradores da sua equipe. Eles ficam disponíveis na lista
          suspensa do apontamento de cada máquina.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[200px] space-y-1">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Nome</Label>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome do colaborador"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
              className="h-10"
            />
          </div>
          {areas.length > 1 && (
            <div className="space-y-1">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">Área</Label>
              <Select value={newArea} onValueChange={setNewArea}>
                <SelectTrigger className="h-10 w-full sm:w-[200px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {areas.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button type="button" onClick={add} className="h-10 gap-2">
            <Plus className="h-4 w-4" /> Adicionar
          </Button>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {areas.map((area) => {
            const items = collaborators.filter((c) => c.area_id === area.id);
            return (
              <div key={area.id} className="rounded-lg border bg-card p-3">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {area.name} · {items.filter((c) => c.active).length} ativos
                </div>
                {items.length === 0 ? (
                  <div className="text-sm text-muted-foreground">
                    Nenhum colaborador cadastrado.
                  </div>
                ) : (
                  <ul className="space-y-1">
                    {items.map((c) => (
                      <CollaboratorRow key={c.id} item={c} onChanged={onChanged} />
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function CollaboratorRow({ item, onChanged }: { item: Collaborator; onChanged: () => void }) {
  const [name, setName] = useState(item.name);
  useEffect(() => setName(item.name), [item.name]);

  const saveName = async () => {
    if (name.trim() === item.name.trim() || !name.trim()) {
      setName(item.name);
      return;
    }
    try {
      await updateCollaborator(item.id, { name });
      toast.success("Nome atualizado");
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao atualizar");
      setName(item.name);
    }
  };

  const toggleActive = async () => {
    try {
      await updateCollaborator(item.id, { active: !item.active });
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao atualizar");
    }
  };

  const remove = async () => {
    if (!confirm(`Remover "${item.name}"?`)) return;
    try {
      await deleteCollaborator(item.id);
      toast.success("Colaborador removido");
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao remover");
    }
  };

  return (
    <li className={cn("flex items-center gap-1", !item.active && "opacity-60")}>
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={saveName}
        className="h-8 text-sm"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0"
        onClick={toggleActive}
        title={item.active ? "Desativar" : "Reativar"}
      >
        {item.active ? (
          <UserMinus className="h-4 w-4" />
        ) : (
          <UserCheck className="h-4 w-4" />
        )}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0 text-destructive"
        onClick={remove}
        title="Remover"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  );
}

function MachineCard({
  machine,
  date,
  userId,
  goal,
  collaboratorOptions,
  operators,
  takenByOther,
  entries,
  justification,
  onChanged,
  corridas,
  itemNome,
  itemBox,
}: {
  corridas: Corrida[];
  itemNome: (id: string) => string;
  itemBox: ReactNode;
  machine: Machine;
  date: string;
  userId: string;
  goal: number;
  collaboratorOptions: string[];
  operators: string[];
  takenByOther: string[];
  entries: {
    hour_slot: number;
    quantity: number;
    observation: string | null;
    origem?: "codi" | "manual";
    qtd_codi?: number | null;
  }[];
  justification: string;
  onChanged: () => void;
}) {
  const [selectedOps, setSelectedOps] = useState<string[]>(operators);
  const opsKey = operators.join("|");
  useEffect(() => {
    setSelectedOps(operators);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opsKey]);

  const [just, setJust] = useState(justification);
  useEffect(() => setJust(justification), [justification]);

  const total = entries.reduce((s, e) => s + (e.quantity || 0), 0);
  const pct = goal > 0 ? Math.round((total / goal) * 100) : 0;

  const saveOperators = async (next: string[]) => {
    setSelectedOps(next);
    const a = [...next].map((s) => s.trim()).sort().join("|");
    const b = [...operators].map((s) => s.trim()).sort().join("|");
    if (a === b) return;
    try {
      await setOperatorsForDate(machine.id, date, next);
      toast.success("Colaboradores salvos");
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao salvar colaboradores");
    }
  };

  const saveJustification = async () => {
    if (just.trim() === justification.trim()) return;
    try {
      await upsertJustification(machine.id, date, just.trim(), userId);
      toast.success("Justificativa salva");
      onChanged();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message ?? "Erro ao salvar justificativa");
    }
  };

  const metaNotMet = goal > 0 && total < goal;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 bg-muted/40 py-3">
        <CardTitle className="text-base">{machine.name}</CardTitle>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="bg-card text-xs">
            META: <span className="ml-1 font-bold">{goal}</span>
          </Badge>
          <Badge
            className={cn(
              "text-xs",
              pct >= 100
                ? "bg-success text-success-foreground"
                : pct >= 70
                ? "bg-warning text-warning-foreground"
                : "bg-destructive text-destructive-foreground",
            )}
          >
            {total} / {goal} ({pct}%)
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[260px] space-y-1">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              Colaboradores (pode selecionar mais de um)
            </Label>
            <CollaboratorMultiSelect
              options={collaboratorOptions}
              selected={selectedOps}
              onChange={saveOperators}
              takenByOther={takenByOther}
              placeholder={
                collaboratorOptions.length === 0
                  ? "Cadastre colaboradores acima"
                  : "Selecionar colaboradores"
              }
              disabled={collaboratorOptions.length === 0}
            />
          </div>
        </div>
        {itemBox}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
          {getApontamentoSlots(date).map((slot) => {
            const e = entries.find((x) => x.hour_slot === slot.index);
            const partes = dividirHora(corridas, slot.index, e?.quantity ?? 0);
            return (
              <SlotInput
                key={slot.index}
                itemTag={partes.map((p) => itemNome(p.corrida.item_id)).join(" → ")}
                itemTitle={
                  e && partes.length > 1
                    ? partes.map((p) => `${itemNome(p.corrida.item_id)}: ${p.qtd}`).join(" · ")
                    : undefined
                }
                slot={slot.label}
                quantity={e?.quantity ?? null}
                observation={e?.observation ?? ""}
                origem={e?.origem}
                qtdCodi={e?.qtd_codi ?? null}
                onSave={async (q, obs) => {
                  try {
                    await upsertEntry(machine.id, date, slot.index, q, obs.trim() || null, userId);
                    onChanged();
                  } catch (err: unknown) {
                    const er = err as { message?: string };
                    toast.error(er.message ?? "Erro ao salvar lançamento");
                  }
                }}
                onDelete={async () => {
                  try {
                    await deleteEntry(machine.id, date, slot.index);
                    onChanged();
                  } catch (err: unknown) {
                    const er = err as { message?: string };
                    toast.error(er.message ?? "Erro ao limpar lançamento");
                  }
                }}
              />
            );
          })}
        </div>
        <div className="space-y-1">
          <Label
            className={cn(
              "text-xs uppercase tracking-wide",
              metaNotMet ? "text-destructive" : "text-muted-foreground",
            )}
          >
            Justificativa (caso a meta do dia não seja cumprida)
            {metaNotMet && !just.trim() && (
              <span className="ml-2 normal-case">— pendente</span>
            )}
          </Label>
          <Textarea
            value={just}
            onChange={(e) => setJust(e.target.value)}
            onBlur={saveJustification}
            placeholder="Ex.: parada por manutenção, falta de material, etc."
            rows={2}
            className="resize-none"
          />
        </div>
      </CardContent>
    </Card>
  );
}

function SlotInput({
  itemTag,
  itemTitle,
  slot,
  quantity,
  observation,
  origem,
  qtdCodi,
  onSave,
  onDelete,
}: {
  slot: string;
  quantity: number | null;
  observation: string;
  origem?: "codi" | "manual";
  qtdCodi: number | null;
  onSave: (q: number, obs: string) => Promise<void>;
  onDelete: () => Promise<void>;
  /** Item(ns) que a máquina estava fazendo nessa hora. */
  itemTag?: string;
  itemTitle?: string;
}) {
  const [q, setQ] = useState<string>(quantity != null ? String(quantity) : "");
  const [obs, setObs] = useState<string>(observation);
  const [limpando, setLimpando] = useState(false);
  useEffect(() => setQ(quantity != null ? String(quantity) : ""), [quantity]);
  useEffect(() => setObs(observation), [observation]);

  const save = async () => {
    if (q === "") {
      // Campo apagado manualmente: se já existia um lançamento, remove de
      // vez (volta pro "—") em vez de deixar o 0/valor antigo grudado.
      if (quantity != null) await onDelete();
      return;
    }
    const num = Number(q);
    if (Number.isNaN(num) || num < 0) return;
    if (num === (quantity ?? -1) && obs === observation) return;
    await onSave(num, obs);
  };

  const limpar = async () => {
    setLimpando(true);
    try {
      await onDelete();
      setQ("");
      setObs("");
    } finally {
      setLimpando(false);
    }
  };

  const isEmpty = quantity == null;
  // Hora lançada sozinha pela contagem do CODI: borda neon azul
  const doCodi = !isEmpty && origem === "codi";
  // Líder corrigiu com o número físico: mostra o do CODI pra comparar/voltar
  const corrigida = !isEmpty && origem === "manual" && qtdCodi != null && qtdCodi !== quantity;
  return (
    <div
      className={cn(
        "rounded-lg border p-2 transition-colors",
        isEmpty ? "border-dashed bg-muted/30" : "bg-card",
        doCodi && "codi-neon",
        corrigida && "border-warning ring-2 ring-warning/60",
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
          {slot}
          {doCodi && (
            <span className="rounded bg-codi/15 px-1 text-[9px] font-bold uppercase tracking-wide text-codi">
              {(quantity ?? 0) < 0 ? "estorno" : "CODI"}
            </span>
          )}
          {corrigida && (
            <span
              title="Alterado manualmente pelo líder (o CODI não mexe mais nesta hora)"
              className="rounded bg-warning px-1 text-[9px] font-bold uppercase tracking-wide text-warning-foreground"
            >
              manual
            </span>
          )}
        </div>
        {!isEmpty && (
          <button
            type="button"
            title={doCodi ? "Limpar (a contagem do CODI preenche de novo em até 1 min)" : "Limpar apontamento (volta pro —)"}
            onClick={limpar}
            disabled={limpando}
            className="rounded p-0.5 text-muted-foreground transition-colors hover:text-destructive disabled:opacity-50"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
      <Input
        type="number"
        min={0}
        inputMode="numeric"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onBlur={save}
        placeholder="—"
        className="h-12 text-center text-lg font-bold"
      />
      <Input
        value={obs}
        onChange={(e) => setObs(e.target.value)}
        onBlur={save}
        placeholder="obs."
        className="mt-1 h-7 text-[11px]"
      />
      {itemTag && (
        <div
          title={itemTitle ?? itemTag}
          className="mt-1 truncate rounded bg-primary/10 px-1 py-0.5 text-center text-[10px] font-semibold text-primary"
        >
          {itemTag}
        </div>
      )}
      {corrigida && (
        <button
          type="button"
          title="Voltar a usar o número do CODI nesta hora"
          onClick={() => onSave(qtdCodi, obs)}
          className="mt-1 w-full rounded border border-codi/40 px-1 py-0.5 text-[10px] font-semibold text-codi transition-colors hover:bg-codi/10"
        >
          CODI: {qtdCodi} · usar
        </button>
      )}
    </div>
  );
}