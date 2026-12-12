import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, CheckCircle2, Clock, FlaskConical, Users, XCircle } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  fetchAreas,
  fetchMachines,
  fetchGoalsRangeAll,
  fetchEntriesRangeAll,
  fetchProducaoDiaAll,
  fetchOvertimeRange,
  fetchAreaDayPeopleRange,
  fetchCorridasRange,
  fetchPlanoRange,
  fetchItems,
} from "@/lib/queries";
import { todayIso } from "@/lib/time-slots";
import {
  addDays,
  calcularDias,
  calcularItens,
  listDays,
  MIN_DIAS_PREVISAO,
  parseIso,
  prever,
  rangeDoPeriodo,
  resumir,
  SEM_ITEM,
  type DiaProd,
  type Periodo,
} from "@/lib/produtividade";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Area } from "@/lib/queries";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/dev-dashboard")({
  component: DevDashboardPage,
});

const PERIODOS: { id: Periodo; label: string }[] = [
  { id: "semana", label: "Esta semana" },
  { id: "semana_passada", label: "Semana passada" },
  { id: "mes", label: "Este mês" },
];

/** Valor do seletor de setor para a comparação de todos. */
const TODOS = "__todos__";

/** Histórico usado na previsão de pessoas. */
const DIAS_HISTORICO = 60;

const fmtInt = (n: number) => Math.round(n).toLocaleString("pt-BR");
const fmtDec = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const DIA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const fmtDia = (iso: string) => `${DIA_SEMANA[parseIso(iso).getDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function DevDashboardPage() {
  const { isPcp, isAdmin, isLider, areas: minhasAreas } = useAuth();
  const fullAccess = isPcp || isAdmin;
  const [periodo, setPeriodo] = useState<Periodo | "datas">("semana");
  const [areaEscolhida, setAreaEscolhida] = useState<string | null>(null);
  // Setor por estação (ex.: Montagem): "todas" ou o id de uma estação
  const [estacao, setEstacao] = useState<string>("todas");
  const hoje = todayIso();
  // Período escolhido nas datas: começa igual a "Este mês"
  const [datas, setDatas] = useState(() => rangeDoPeriodo("mes", hoje));
  const datasOk = datas.from && datas.to && datas.from <= datas.to && datas.to <= hoje;
  const { from, to } =
    periodo === "datas"
      ? datasOk
        ? datas
        : rangeDoPeriodo("mes", hoje)
      : rangeDoPeriodo(periodo, hoje);
  const histFrom = [from, addDays(to, -(DIAS_HISTORICO - 1))].sort()[0];

  const areasQ = useQuery({ queryKey: ["areas"], queryFn: fetchAreas });
  const areas = useMemo(() => {
    const prod = (areasQ.data ?? []).filter((a) => a.mode === "production");
    if (!fullAccess && isLider) {
      const ids = new Set(minhasAreas.map((a) => a.id));
      return prod.filter((a) => ids.has(a.id));
    }
    return prod;
  }, [areasQ.data, fullAccess, isLider, minhasAreas]);

  // "todos" = comparação lado a lado de todos os setores
  const todosSetores = areaEscolhida === TODOS && areas.length > 1;
  const areaId = todosSetores
    ? null
    : areaEscolhida && areas.some((a) => a.id === areaEscolhida)
      ? areaEscolhida
      : (areas.find((a) => a.name.toLowerCase() === "montagem") ?? areas[0])?.id ?? null;
  const area = areas.find((a) => a.id === areaId);
  const areaIds = useMemo(() => (todosSetores ? areas.map((a) => a.id) : areaId ? [areaId] : []), [todosSetores, areas, areaId]);

  const machinesQ = useQuery({
    queryKey: ["machines", "areas", areaIds],
    queryFn: () => fetchMachines(areaIds),
    enabled: areaIds.length > 0,
  });
  const machineIds = useMemo(() => (machinesQ.data ?? []).map((m) => m.id), [machinesQ.data]);

  const dadosQ = useQuery({
    queryKey: ["dev-dashboard", areaIds, histFrom, from, to, machineIds],
    enabled: areaIds.length > 0 && machinesQ.isSuccess,
    queryFn: async () => {
      const [goals, porDia, overtimeDays, people] = await Promise.all([
        fetchGoalsRangeAll(histFrom, to, machineIds),
        fetchProducaoDiaAll(histFrom, to, machineIds),
        fetchOvertimeRange(histFrom, to),
        fetchAreaDayPeopleRange(histFrom, to),
      ]);
      // Hora a hora só para os itens de um setor, e só no período escolhido
      const [entries, corridas, plano, catalogo] = todosSetores
        ? [[], [], [], []]
        : await Promise.all([
            fetchEntriesRangeAll(from, to, machineIds),
            fetchCorridasRange(from, to, machineIds),
            fetchPlanoRange(from, to),
            fetchItems(),
          ]);
      return { goals, porDia, overtimeDays, people, entries, corridas, plano, catalogo };
    },
  });

  const estacoes = area?.por_posto ? (machinesQ.data ?? []) : [];
  const estacaoId = estacoes.some((m) => m.id === estacao) ? estacao : null;
  const estacaoNome = estacoes.find((m) => m.id === estacaoId)?.name;

  const temDado = (d: DiaProd) => d.meta > 0 || d.produzido !== 0;

  const calc = useMemo(() => {
    if (todosSetores || !dadosQ.data || !machinesQ.data || !areaId) return null;
    const { goals, porDia, overtimeDays, people, entries, corridas, plano, catalogo } = dadosQ.data;
    const todas = machinesQ.data;
    const machines = estacaoId ? todas.filter((m) => m.id === estacaoId) : todas;
    const base = {
      machines,
      goals,
      entries: porDia,
      overtimeDays,
      people: people.filter((p) => p.area_id === areaId),
    };
    const dias = calcularDias({ ...base, days: listDays(from, to) }).filter(temDado);
    // hoje ainda não acabou: fica fora do histórico e das contas do período
    const historico = calcularDias({ ...base, days: listDays(histFrom, to) }).filter((d) => temDado(d) && d.day !== hoje);
    const resumo = resumir(dias, hoje);
    return {
      dias,
      resumo,
      itens: calcularItens({
        ...base,
        entries,
        days: listDays(from, to),
        corridas,
        // plano do setor; com estação escolhida, só o plano dela
        plano: plano.filter(
          (p) => p.area_id === areaId && (!estacaoId || p.machine_id === estacaoId),
        ),
        itemNames: new Map(catalogo.map((c) => [c.id, c.description ? `${c.code} · ${c.description}` : c.code])),
      }),
      previsao: prever(historico, resumo.mediaMeta),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todosSetores, dadosQ.data, machinesQ.data, areaId, estacaoId, from, to, histFrom, hoje]);

  const setores = useMemo(() => {
    if (!todosSetores || !dadosQ.data || !machinesQ.data) return null;
    const { goals, porDia, overtimeDays, people } = dadosQ.data;
    return areas.map((a) => {
      const dias = calcularDias({
        days: listDays(from, to),
        machines: machinesQ.data.filter((m) => m.area_id === a.id),
        goals,
        entries: porDia,
        overtimeDays,
        people: people.filter((p) => p.area_id === a.id),
      }).filter(temDado);
      return { area: a, resumo: resumir(dias, hoje) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todosSetores, dadosQ.data, machinesQ.data, areas, from, to, hoje]);

  return (
    <div className="space-y-5">
      {/* Faixa de desenvolvimento */}
      <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm text-foreground">
        <FlaskConical className="h-4 w-4 shrink-0 text-primary" />
        <span>
          <strong className="font-semibold">Em desenvolvimento.</strong>{" "}
          <span className="text-muted-foreground">Os números ainda estão sendo conferidos e podem mudar.</span>
        </span>
      </div>

      {/* Título e filtros */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Produtividade</h1>
          <p className="text-sm text-muted-foreground">
            {todosSetores ? "Todos os setores" : area?.name ?? "—"}
            {estacaoNome ? ` · ${estacaoNome}` : ""} · {fmtDia(from)} a {fmtDia(to)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={todosSetores ? TODOS : areaId ?? undefined}
            onValueChange={(v) => {
              setAreaEscolhida(v);
              setEstacao("todas");
            }}
          >
            <SelectTrigger className="h-9 w-[180px]">
              <SelectValue placeholder="Setor" />
            </SelectTrigger>
            <SelectContent>
              {areas.length > 1 && <SelectItem value={TODOS}>Todos os setores</SelectItem>}
              {areas.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {estacoes.length > 0 && (
            <Select value={estacaoId ?? "todas"} onValueChange={setEstacao}>
              <SelectTrigger className="h-9 w-[230px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as estações</SelectItem>
                {estacoes.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className="inline-flex rounded-lg border bg-card p-0.5">
            {PERIODOS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriodo(p.id)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  periodo === p.id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPeriodo("datas")}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                periodo === "datas" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Escolher datas
            </button>
          </div>
          {periodo === "datas" && (
            <div className="flex items-center gap-2 rounded-lg border bg-card px-2 py-1">
              <span className="text-xs text-muted-foreground">de</span>
              <input
                type="date"
                value={datas.from}
                max={hoje}
                onChange={(e) => setDatas((d) => ({ ...d, from: e.target.value }))}
                className="h-7 rounded-md bg-transparent px-1 text-sm font-medium outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              <span className="text-xs text-muted-foreground">até</span>
              <input
                type="date"
                value={datas.to}
                max={hoje}
                onChange={(e) => setDatas((d) => ({ ...d, to: e.target.value }))}
                className="h-7 rounded-md bg-transparent px-1 text-sm font-medium outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              {!datasOk && <span className="text-xs text-destructive">datas inválidas</span>}
            </div>
          )}
        </div>
      </div>

      {dadosQ.isError ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-destructive">
            Não foi possível carregar os dados: {(dadosQ.error as { message?: string })?.message ?? "erro"}
          </CardContent>
        </Card>
      ) : todosSetores ? (
        setores ? (
          <TabelaSetores setores={setores} onAbrir={(id) => setAreaEscolhida(id)} />
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">Carregando…</CardContent>
          </Card>
        )
      ) : !calc ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">Carregando…</CardContent>
        </Card>
      ) : (
        <Conteudo calc={calc} hoje={hoje} />
      )}
    </div>
  );
}

type Calc = {
  dias: DiaProd[];
  resumo: ReturnType<typeof resumir>;
  itens: ReturnType<typeof calcularItens>;
  previsao: ReturnType<typeof prever>;
};

function Conteudo({ calc, hoje }: { calc: Calc; hoje: string }) {
  const { dias, resumo, itens, previsao } = calc;
  const real = resumo.realidade;
  const pctBatida = resumo.diasComMeta ? resumo.diasBatidos / resumo.diasComMeta : 0;

  if (!dias.length) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Nenhuma meta ou produção lançada neste período.
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      {/* 4 números do topo */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          titulo="Produzido"
          valor={fmtInt(resumo.produzido)}
          rodape={
            <>
              meta {fmtInt(resumo.metaTotal)}
              {resumo.emAndamento && <span className="block">hoje ainda em andamento, fora da conta</span>}
            </>
          }
        />
        <Kpi
          titulo="Meta batida"
          valor={
            <>
              {resumo.diasBatidos}
              <span className="text-base font-medium text-muted-foreground"> de {resumo.diasComMeta} dias</span>
            </>
          }
          rodape={
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${pctBatida * 100}%` }} />
            </div>
          }
        />
        <Kpi
          titulo="Média por dia"
          valor={resumo.mediaProduzido !== null ? fmtInt(resumo.mediaProduzido) : "—"}
          rodape={
            resumo.mediaMeta !== null ? (
              <span className={cn(resumo.mediaProduzido! >= resumo.mediaMeta ? "text-success" : "text-destructive")}>
                meta média {fmtInt(resumo.mediaMeta)}
              </span>
            ) : (
              "sem meta no período"
            )
          }
        />
        <Kpi
          titulo="Peças / pessoa / hora"
          valor={resumo.ppph !== null ? fmtDec(resumo.ppph) : "—"}
          rodape={
            resumo.mediaPessoas !== null
              ? `média de ${fmtDec(resumo.mediaPessoas)} pessoas`
              : "falta a QTD CLB nas Metas"
          }
        />
      </div>

      {/* Meta fora da realidade */}
      {real?.fora && (
        <div className="flex gap-3 rounded-xl border border-warning/60 bg-warning/10 p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning/25 text-warning-foreground">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="space-y-1 text-sm">
            <p className="font-semibold">Meta fora da realidade</p>
            <p className="text-muted-foreground">
              Bateu a meta em <strong className="text-foreground">{resumo.diasBatidos} de {resumo.diasComMeta} dias</strong>.
              A produção média foi <strong className="text-foreground">{fmtInt(resumo.mediaProduzido!)}</strong> por dia,{" "}
              <strong className="text-foreground">{Math.round(real.pctDaMeta * 100)}% da meta</strong> média de{" "}
              {fmtInt(resumo.mediaMeta!)}. Pelo que o setor vem fazendo, uma meta alcançável fica perto de{" "}
              <strong className="text-foreground">{fmtInt(real.metaAlcancavel)} por dia</strong>.
            </p>
            {real.pessoasNecessarias !== null && resumo.mediaPessoas !== null && (
              <p className="text-muted-foreground">
                Para {fmtInt(resumo.mediaMeta!)} no ritmo atual, precisaria de umas{" "}
                <strong className="text-foreground">{real.pessoasNecessarias} pessoas</strong>. Hoje a média é{" "}
                {fmtDec(resumo.mediaPessoas)}.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Gráfico */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="text-base">Meta x Produzido por dia</CardTitle>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-primary" /> Produzido (bateu)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-primary/35" /> Produzido (não bateu)
            </span>
            {resumo.emAndamento && (
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-muted-foreground/30" /> Hoje (em andamento)
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded bg-foreground/70" /> Meta
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <GraficoDias dias={dias} hoje={hoje} />
        </CardContent>
      </Card>

      {/* Dia a dia */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Dia a dia</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 text-left font-medium">Dia</th>
                <th className="py-2 text-right font-medium">Meta</th>
                <th className="py-2 text-right font-medium">Produzido</th>
                <th className="py-2 text-center font-medium">Bateu</th>
                <th className="py-2 text-right font-medium">Pessoas</th>
                <th className="py-2 text-right font-medium">Horas</th>
                <th className="py-2 text-right font-medium">Peças/pessoa/h</th>
              </tr>
            </thead>
            <tbody>
              {dias.map((d) => (
                <tr key={d.day} className="border-b last:border-0">
                  <td className="py-2 font-medium capitalize">
                    {fmtDia(d.day)}
                    {d.overtime && <span className="ml-1.5 text-[10px] font-semibold text-primary">H.EXTRA</span>}
                    {d.day === hoje && (
                      <span className="ml-1.5 text-[10px] font-semibold uppercase text-muted-foreground">em andamento</span>
                    )}
                  </td>
                  <td className="py-2 text-right tabular-nums">{d.meta > 0 ? fmtInt(d.meta) : "—"}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">{fmtInt(d.produzido)}</td>
                  <td className="py-2 text-center">
                    {d.day === hoje ? (
                      <Clock className="mx-auto h-4 w-4 text-muted-foreground" aria-label="em andamento" />
                    ) : d.bateu === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : d.bateu ? (
                      <CheckCircle2 className="mx-auto h-4 w-4 text-success" aria-label="bateu" />
                    ) : (
                      <XCircle className="mx-auto h-4 w-4 text-destructive" aria-label="não bateu" />
                    )}
                  </td>
                  <td className="py-2 text-right tabular-nums">{d.pessoas ?? <span className="text-muted-foreground">—</span>}</td>
                  <td className="py-2 text-right tabular-nums text-muted-foreground">{fmtDec(d.horas)}</td>
                  <td className="py-2 text-right tabular-nums">{d.ppph !== null ? fmtDec(d.ppph) : <span className="text-muted-foreground">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Por item */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Por item</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {itens.length === 0 || (itens.length === 1 && !itens[0].itemId) ? (
            <p className="py-4 text-sm text-muted-foreground">
              Nenhum item neste período. O PCP planeja os itens do dia na tela Metas, e o líder inicia o item no
              Apontamento quando começa a fazer.
            </p>
          ) : (
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 text-left font-medium">Item</th>
                  <th className="py-2 text-right font-medium">Planejado</th>
                  <th className="py-2 text-right font-medium">Produzido</th>
                  <th className="py-2 text-right font-medium">% do plano</th>
                  <th className="py-2 text-right font-medium">Horas</th>
                  <th className="py-2 text-right font-medium">Peças/hora</th>
                  <th className="py-2 text-right font-medium">Peças/pessoa/h</th>
                  <th className="py-2 text-right font-medium">Dias</th>
                </tr>
              </thead>
              <tbody>
                {itens.map((it) => {
                  const pct = it.planejado > 0 ? it.produzido / it.planejado : null;
                  return (
                  <tr key={it.itemId ?? SEM_ITEM} className={cn("border-b last:border-0", !it.itemId && "text-muted-foreground")}>
                    <td className="py-2 font-medium">
                      {it.item}
                      {it.foraDoPlano && (
                        <span className="ml-2 rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-warning-foreground">
                          fora do plano
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums">{it.planejado > 0 ? fmtInt(it.planejado) : "—"}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">{fmtInt(it.produzido)}</td>
                    <td
                      className={cn(
                        "py-2 text-right font-semibold tabular-nums",
                        pct !== null && (pct >= 1 ? "text-success" : pct < 0.8 ? "text-destructive" : ""),
                      )}
                    >
                      {pct !== null ? `${Math.round(pct * 100)}%` : "—"}
                    </td>
                    <td className="py-2 text-right tabular-nums">{!it.itemId ? "—" : fmtDec(it.horas)}</td>
                    <td className="py-2 text-right tabular-nums">{it.porHora !== null ? fmtDec(it.porHora) : "—"}</td>
                    <td className="py-2 text-right tabular-nums">{it.ppph !== null ? fmtDec(it.ppph) : "—"}</td>
                    <td className="py-2 text-right tabular-nums">{it.dias}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Previsão + conferência */}
      <div className="grid gap-3 md:grid-cols-2">
        <Card>
          <CardContent className="flex gap-3 py-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Users className="h-4 w-4" />
            </div>
            <div className="text-sm">
              <p className="font-semibold">Previsão de pessoas</p>
              {previsao.ok ? (
                <p className="mt-0.5 text-muted-foreground">
                  Para a meta de <strong className="text-foreground">{fmtInt(previsao.meta)}</strong> num dia de{" "}
                  {previsao.horas}h, no ritmo do histórico ({fmtDec(previsao.ppph)} peças/pessoa/h), precisa de umas{" "}
                  <strong className="text-foreground">{previsao.pessoas} pessoas</strong>.
                </p>
              ) : (
                <p className="mt-0.5 text-muted-foreground">
                  Ainda juntando dados: {Math.min(previsao.diasComDado, MIN_DIAS_PREVISAO)} de {MIN_DIAS_PREVISAO} dias com QTD CLB
                  {previsao.diasComDado >= MIN_DIAS_PREVISAO ? " (falta meta no período)" : ""}.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
        <Card className={cn(resumo.diasMetaErrada.length > 0 && "border-destructive/50 bg-destructive/5")}>
          <CardContent className="flex gap-3 py-4">
            <div
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                resumo.diasMetaErrada.length ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success",
              )}
            >
              {resumo.diasMetaErrada.length ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            </div>
            <div className="text-sm">
              <p className="font-semibold">Conferência da meta</p>
              {resumo.diasMetaErrada.length ? (
                <p className="mt-0.5 text-destructive">
                  Meta calculada errada em {resumo.diasMetaErrada.map((d) => fmtDia(d.day)).join(", ")}: a soma das
                  metas dos postos não bate com a soma da meta hora a hora.
                </p>
              ) : (
                <p className="mt-0.5 text-muted-foreground">
                  Ok. A meta foi somada de 2 jeitos (pelos postos e hora a hora) e deu igual em todos os dias.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Kpi({ titulo, valor, rodape }: { titulo: string; valor: ReactNode; rodape: ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-1 p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{titulo}</p>
        <p className="text-3xl font-bold tabular-nums tracking-tight">{valor}</p>
        <div className="text-xs text-muted-foreground">{rodape}</div>
      </CardContent>
    </Card>
  );
}

function GraficoDias({ dias, hoje }: { dias: DiaProd[]; hoje: string }) {
  const data = dias.map((d) => ({
    dia: fmtDia(d.day),
    produzido: d.produzido,
    meta: d.meta > 0 ? d.meta : null,
    bateu: d.bateu,
    emAndamento: d.day === hoje,
  }));
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="dia" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={48}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickFormatter={(v: number) => v.toLocaleString("pt-BR")}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as (typeof data)[number];
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <p className="mb-1 font-semibold capitalize">{label}</p>
                  <p>
                    Produzido: <strong className="tabular-nums">{fmtInt(p.produzido)}</strong>
                  </p>
                  <p>
                    Meta: <strong className="tabular-nums">{p.meta !== null ? fmtInt(p.meta) : "—"}</strong>
                  </p>
                  {p.emAndamento ? (
                    <p className="text-muted-foreground">Em andamento (o dia ainda não acabou)</p>
                  ) : (
                    p.bateu !== null && (
                      <p className={p.bateu ? "text-success" : "text-destructive"}>{p.bateu ? "Bateu a meta" : "Não bateu"}</p>
                    )
                  )}
                </div>
              );
            }}
          />
          <Bar dataKey="produzido" radius={[4, 4, 0, 0]} maxBarSize={44}>
            {data.map((d) => (
              <Cell
                key={d.dia}
                fill={d.emAndamento ? "var(--muted-foreground)" : "var(--primary)"}
                fillOpacity={d.emAndamento ? 0.3 : d.bateu === false ? 0.35 : 1}
              />
            ))}
          </Bar>
          <Line
            type="linear"
            dataKey="meta"
            stroke="var(--foreground)"
            strokeOpacity={0.7}
            strokeWidth={2}
            dot={{ r: 4, fill: "var(--background)", strokeWidth: 2 }}
            activeDot={{ r: 5 }}
            connectNulls
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function TabelaSetores({
  setores,
  onAbrir,
}: {
  setores: { area: Area; resumo: ReturnType<typeof resumir> }[];
  onAbrir: (areaId: string) => void;
}) {
  const algumAndamento = setores.some((s) => s.resumo.emAndamento);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Todos os setores</CardTitle>
        <p className="text-xs text-muted-foreground">
          Um setor por linha. Os setores não são somados: a mesma peça passa por vários setores e cada um conta numa
          unidade. Clique num setor para abrir o detalhe.
          {algumAndamento && " O dia de hoje está em andamento e não entra na conta."}
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
              <th className="py-2 text-left font-medium">Setor</th>
              <th className="py-2 text-right font-medium">Produzido</th>
              <th className="py-2 text-right font-medium">Meta</th>
              <th className="py-2 text-right font-medium">% da meta</th>
              <th className="py-2 text-right font-medium">Meta batida</th>
              <th className="py-2 text-right font-medium">Pessoas</th>
              <th className="py-2 text-right font-medium">Peças/pessoa/h</th>
              <th className="py-2 pl-4 text-left font-medium">Situação</th>
            </tr>
          </thead>
          <tbody>
            {setores.map(({ area, resumo }) => {
              const pct = resumo.metaTotal > 0 ? resumo.produzido / resumo.metaTotal : null;
              const real = resumo.realidade;
              return (
                <tr
                  key={area.id}
                  onClick={() => onAbrir(area.id)}
                  className="cursor-pointer border-b transition-colors last:border-0 hover:bg-muted/40"
                >
                  <td className="py-2.5 font-semibold">{area.name}</td>
                  <td className="py-2.5 text-right tabular-nums">{fmtInt(resumo.produzido)}</td>
                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                    {resumo.metaTotal > 0 ? fmtInt(resumo.metaTotal) : "—"}
                  </td>
                  <td
                    className={cn(
                      "py-2.5 text-right font-semibold tabular-nums",
                      pct === null ? "text-muted-foreground" : pct >= 1 ? "text-success" : pct < 0.8 ? "text-destructive" : "",
                    )}
                  >
                    {pct === null ? "—" : `${Math.round(pct * 100)}%`}
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {resumo.diasComMeta ? `${resumo.diasBatidos} de ${resumo.diasComMeta}` : "—"}
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {resumo.mediaPessoas !== null ? fmtDec(resumo.mediaPessoas) : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {resumo.ppph !== null ? fmtDec(resumo.ppph) : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="py-2.5 pl-4">
                    {real?.fora ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-foreground">
                        <AlertTriangle className="h-3 w-3" /> Meta fora da realidade
                      </span>
                    ) : real ? (
                      <span className="inline-flex items-center gap-1 text-xs text-success">
                        <CheckCircle2 className="h-3 w-3" /> ok
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">poucos dias</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
