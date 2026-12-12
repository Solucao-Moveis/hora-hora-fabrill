/**
 * Contas do Dev Dashboard: produtividade por dia, por pessoa e por item.
 * Usa as mesmas regras de meta do Dashboard (time-slots.ts), para os números baterem.
 */
import type { Corrida, Entry, Goal, Machine, PlanoItem } from "@/lib/queries";
import { ALL_TIME_SLOTS, effectiveDayGoal, expectedForSlot, getGoalTimeSlots } from "@/lib/time-slots";

/** Mínimo de dias com pessoas para mostrar a previsão. */
export const MIN_DIAS_PREVISAO = 5;
/** Item usado quando a hora não tem item iniciado pelo líder. */
export const SEM_ITEM = "Sem item";

export type DiaProd = {
  day: string;
  overtime: boolean;
  /** Meta do dia somando as metas dos postos (jeito 1). */
  meta: number;
  /** Meta do dia somando a meta de cada hora (jeito 2): tem que dar igual. */
  metaPorHora: number;
  produzido: number;
  bateu: boolean | null;
  /** Horas do expediente do dia (com hora extra, sexta etc.). */
  horas: number;
  pessoas: number | null;
  /** Peças por pessoa por hora. */
  ppph: number | null;
};

export type ItemProd = {
  /** id do item (vazio = sem item). */
  itemId: string | null;
  item: string;
  produzido: number;
  /** Quanto o PCP planejou do item no período (0 = não estava no plano). */
  planejado: number;
  /** Algum início deste item foi fora do plano do PCP. */
  foraDoPlano: boolean;
  /** Horas de máquina com o item (hora da troca conta a fração das peças). */
  horas: number;
  /** Horas x pessoas (só dos dias com QTD CLB). */
  pessoaHoras: number;
  /** Produção das horas que têm QTD CLB, para o peças/pessoa/hora. */
  produzidoComPessoas: number;
  dias: number;
  porHora: number | null;
  ppph: number | null;
};

/** QTD CLB de um dia: machine_id vazio = setor todo; preenchido = estação. */
export type PessoasDia = { day: string; machine_id: string | null; people: number };

type Entrada = {
  days: string[];
  /** Estações consideradas (o setor todo ou só uma estação). */
  machines: Machine[];
  goals: Goal[];
  entries: Entry[];
  overtimeDays: Set<string>;
  people: PessoasDia[];
  /** Itens iniciados/finalizados pelo líder. */
  corridas?: Corrida[];
  /** Plano do PCP (já filtrado para o setor/estação escolhidos). */
  plano?: PlanoItem[];
  /** id do item → nome para mostrar (código do cadastro). */
  itemNames?: Map<string, string>;
};

/** Último índice de hora (19h). Item rodando vai até aqui. */
const ULTIMO_SLOT = ALL_TIME_SLOTS.at(-1)!.index;

export type ParteDaHora = { corrida: Corrida; qtd: number; fracao: number };

function horasDoDia(day: string, overtime: boolean): number {
  return getGoalTimeSlots(overtime, day).reduce((s, t) => s + t.minutes, 0) / 60;
}

/**
 * Pessoas no dia para as estações escolhidas: soma a QTD CLB das estações
 * (setor por estação, ex.: Montagem). Se não houver por estação, usa a do setor.
 */
export function pessoasDoDia(day: string, ids: Set<string>, people: PessoasDia[]): number | null {
  const doDia = people.filter((p) => p.day === day);
  const porEstacao = doDia.filter((p) => p.machine_id && ids.has(p.machine_id));
  if (porEstacao.length) return porEstacao.reduce((s, p) => s + p.people, 0);
  return doDia.find((p) => !p.machine_id)?.people ?? null;
}

export function calcularDias({ days, machines, goals, entries, overtimeDays, people }: Entrada): DiaProd[] {
  const ids = new Set(machines.map((m) => m.id));
  return days.map((day) => {
    const overtime = overtimeDays.has(day);
    const metasDia = goals.filter((g) => g.goal_date === day && ids.has(g.machine_id) && g.goal > 0);
    const meta = metasDia.reduce((s, g) => s + effectiveDayGoal(g.goal, overtime, day), 0);
    const slots = getGoalTimeSlots(overtime, day);
    const metaPorHora = metasDia.reduce(
      (s, g) => s + slots.reduce((t, sl) => t + expectedForSlot(g.goal, sl.index, day, overtime), 0),
      0,
    );
    const produzido = entries
      .filter((e) => e.entry_date === day && ids.has(e.machine_id))
      .reduce((s, e) => s + e.quantity, 0);
    const horas = horasDoDia(day, overtime);
    const pessoas = pessoasDoDia(day, ids, people);
    const ppph = pessoas && pessoas > 0 && horas > 0 && produzido > 0 ? produzido / (pessoas * horas) : null;
    return {
      day,
      overtime,
      meta,
      metaPorHora,
      produzido,
      bateu: meta > 0 ? produzido >= meta : null,
      horas,
      pessoas,
      ppph,
    };
  });
}

/**
 * Como a produção de uma hora se divide entre os itens do líder.
 * - 1 item na hora: leva tudo.
 * - Troca na hora: o item que acabou nela leva qtd_ultima_hora; o último a começar leva o resto.
 * corridas: as da máquina no dia (qualquer ordem).
 */
export function dividirHora(corridas: Corrida[], slot: number, total: number): ParteDaHora[] {
  const cobrem = corridas
    .filter((c) => c.start_slot <= slot && slot <= (c.end_slot ?? ULTIMO_SLOT))
    .sort((a, b) => a.start_slot - b.start_slot || (a.end_slot ?? ULTIMO_SLOT + 1) - (b.end_slot ?? ULTIMO_SLOT + 1));
  if (!cobrem.length) return [];
  if (cobrem.length === 1) return [{ corrida: cobrem[0], qtd: total, fracao: 1 }];
  // estorno do CODI (hora negativa): vai todo para o item mais recente
  if (total <= 0) {
    return cobrem.map((c, i) => {
      const ultimo = i === cobrem.length - 1;
      return { corrida: c, qtd: ultimo ? total : 0, fracao: ultimo ? 1 : 0 };
    });
  }
  let usado = 0;
  const partes = cobrem.map((c, i) => {
    if (i === cobrem.length - 1) return { corrida: c, qtd: total - usado, fracao: 0 };
    const qtd = Math.min(c.end_slot === slot ? (c.qtd_ultima_hora ?? 0) : 0, total - usado);
    usado += qtd;
    return { corrida: c, qtd, fracao: 0 };
  });
  for (const p of partes) p.fracao = p.qtd / total;
  return partes;
}

/**
 * Produção por item, a partir dos itens que o líder iniciou/finalizou em cada máquina.
 * - A hora conta para o item só se teve lançamento (o líder ou o CODI lançou a hora).
 * - Hora da troca: dividida pelas peças (dividirHora).
 * - Pessoas: as da estação (setor por estação); senão as do setor divididas
 *   igualmente entre as máquinas que tiveram lançamento no dia.
 */
export function calcularItens({ days, machines, entries, people, corridas = [], plano = [], itemNames }: Entrada): ItemProd[] {
  const ids = new Set(machines.map((m) => m.id));
  type Acc = ItemProd & { diasSet: Set<string> };
  const acc = new Map<string, Acc>();
  const nome = (id: string) => itemNames?.get(id) ?? "(item removido)";
  const get = (id: string | null) => {
    const k = id ?? "__sem__";
    let it = acc.get(k);
    if (!it) {
      it = {
        itemId: id,
        item: id ? nome(id) : SEM_ITEM,
        produzido: 0,
        planejado: 0,
        foraDoPlano: false,
        horas: 0,
        pessoaHoras: 0,
        produzidoComPessoas: 0,
        dias: 0,
        porHora: null,
        ppph: null,
        diasSet: new Set(),
      };
      acc.set(k, it);
    }
    return it;
  };

  for (const p of plano) get(p.item_id).planejado += p.quantidade;

  for (const day of days) {
    const qtd = new Map<string, number>(); // "machine|slot" → peças
    for (const e of entries) {
      if (e.entry_date !== day || !ids.has(e.machine_id)) continue;
      const k = `${e.machine_id}|${e.hour_slot}`;
      qtd.set(k, (qtd.get(k) ?? 0) + e.quantity);
    }
    const maquinasComLancamento = new Set([...qtd.keys()].map((k) => k.split("|")[0])).size || 1;
    const pessoasSetor = pessoasDoDia(day, ids, people.filter((p) => !p.machine_id));
    for (const m of machines) {
      const doDia = corridas.filter((c) => c.machine_id === m.id && c.day === day);
      for (const c of doDia) if (c.fora_do_plano) get(c.item_id).foraDoPlano = true;
      const estacao = pessoasDoDia(day, new Set([m.id]), people.filter((p) => p.machine_id));
      const pessoas = estacao ?? (pessoasSetor ? pessoasSetor / maquinasComLancamento : null);
      for (const slot of ALL_TIME_SLOTS) {
        const k = `${m.id}|${slot.index}`;
        if (!qtd.has(k)) continue; // hora sem lançamento não conta
        const q = qtd.get(k)!;
        const h = slot.minutes / 60;
        const partes = dividirHora(doDia, slot.index, q);
        if (!partes.length) {
          if (q !== 0) {
            const it = get(null);
            it.produzido += q;
            it.diasSet.add(day);
          }
          continue;
        }
        for (const p of partes) {
          const it = get(p.corrida.item_id);
          it.produzido += p.qtd;
          it.horas += h * p.fracao;
          it.diasSet.add(day);
          if (pessoas && pessoas > 0) {
            it.pessoaHoras += pessoas * h * p.fracao;
            it.produzidoComPessoas += p.qtd;
          }
        }
      }
    }
  }

  return [...acc.values()]
    .map(({ diasSet, ...it }) => ({
      ...it,
      dias: diasSet.size,
      porHora: it.itemId && it.horas > 0 ? it.produzido / it.horas : null,
      ppph: it.pessoaHoras > 0 ? it.produzidoComPessoas / it.pessoaHoras : null,
    }))
    .sort((a, b) => {
      if (!a.itemId) return 1;
      if (!b.itemId) return -1;
      return b.produzido - a.produzido || b.planejado - a.planejado;
    });
}

/** Meta fora da realidade: batida em menos de 30% dos dias E média produzida abaixo de 80% da meta. */
export const LIMITE_DIAS_BATIDOS = 0.3;
export const LIMITE_PCT_META = 0.8;
/** Mínimo de dias fechados com meta para julgar a meta. */
export const MIN_DIAS_REALIDADE = 3;

export type Realidade = {
  fora: boolean;
  /** Parte dos dias em que bateu (0 a 1). */
  pctDiasBatidos: number;
  /** Média produzida ÷ média da meta (0 a 1+). */
  pctDaMeta: number;
  /** Meta que o histórico do período sustenta (média produzida, de 10 em 10). */
  metaAlcancavel: number;
  /** Pessoas que a meta média pediria no ritmo do período (só com QTD CLB). */
  pessoasNecessarias: number | null;
};

export type Resumo = {
  diasComMeta: number;
  diasBatidos: number;
  produzido: number;
  metaTotal: number;
  mediaProduzido: number | null;
  mediaMeta: number | null;
  mediaPessoas: number | null;
  /** Peças/pessoa/hora do período = produção ÷ (pessoas × horas), só dias com QTD CLB. */
  ppph: number | null;
  /** Dias em que os 2 jeitos de somar a meta deram diferente. */
  diasMetaErrada: DiaProd[];
  /** O dia de hoje, que ainda não acabou: aparece, mas não entra nas contas. */
  emAndamento: DiaProd | null;
  /** null = ainda poucos dias para julgar a meta. */
  realidade: Realidade | null;
};

/** Resumo do período. O dia de hoje (em andamento) fica fora das contas. */
export function resumir(dias: DiaProd[], hoje?: string): Resumo {
  const fechados = dias.filter((d) => d.day !== hoje);
  const comMeta = fechados.filter((d) => d.meta > 0);
  const comPessoas = fechados.filter((d) => d.pessoas && d.pessoas > 0 && d.produzido > 0);
  const pessoaHoras = comPessoas.reduce((s, d) => s + d.pessoas! * d.horas, 0);
  const prodComPessoas = comPessoas.reduce((s, d) => s + d.produzido, 0);
  const diasBatidos = comMeta.filter((d) => d.bateu).length;
  const mediaProduzido = comMeta.length ? comMeta.reduce((s, d) => s + d.produzido, 0) / comMeta.length : null;
  const mediaMeta = comMeta.length ? comMeta.reduce((s, d) => s + d.meta, 0) / comMeta.length : null;
  const mediaPessoas = comPessoas.length ? comPessoas.reduce((s, d) => s + d.pessoas!, 0) / comPessoas.length : null;
  const ppph = pessoaHoras > 0 ? prodComPessoas / pessoaHoras : null;

  let realidade: Realidade | null = null;
  if (comMeta.length >= MIN_DIAS_REALIDADE && mediaMeta && mediaProduzido !== null) {
    const pctDiasBatidos = diasBatidos / comMeta.length;
    const pctDaMeta = mediaProduzido / mediaMeta;
    const horasMedias = comPessoas.length ? comPessoas.reduce((s, d) => s + d.horas, 0) / comPessoas.length : 0;
    realidade = {
      fora: pctDiasBatidos < LIMITE_DIAS_BATIDOS && pctDaMeta < LIMITE_PCT_META,
      pctDiasBatidos,
      pctDaMeta,
      metaAlcancavel: Math.round(mediaProduzido / 10) * 10,
      pessoasNecessarias: ppph && horasMedias ? Math.ceil(mediaMeta / (ppph * horasMedias)) : null,
    };
  }

  return {
    diasComMeta: comMeta.length,
    diasBatidos,
    produzido: fechados.reduce((s, d) => s + d.produzido, 0),
    metaTotal: comMeta.reduce((s, d) => s + d.meta, 0),
    mediaProduzido,
    mediaMeta,
    mediaPessoas,
    ppph,
    diasMetaErrada: comMeta.filter((d) => Math.abs(d.meta - d.metaPorHora) > 0.5),
    emAndamento: dias.find((d) => d.day === hoje) ?? null,
    realidade,
  };
}

export type Previsao =
  | { ok: false; diasComDado: number }
  | { ok: true; diasComDado: number; ppph: number; meta: number; horas: number; pessoas: number };

/**
 * Quantas pessoas a meta pede, pelo ritmo do histórico (peças/pessoa/hora).
 * Conta: meta ÷ (ritmo × horas de um dia normal), arredondado para cima.
 */
export function prever(historico: DiaProd[], meta: number | null): Previsao {
  const base = historico.filter((d) => d.ppph !== null);
  if (base.length < MIN_DIAS_PREVISAO || !meta) return { ok: false, diasComDado: base.length };
  const ph = base.reduce((s, d) => s + d.pessoas! * d.horas, 0);
  const prod = base.reduce((s, d) => s + d.produzido, 0);
  const ppph = prod / ph;
  const horas = 9; // dia normal: 08h a 17h
  return { ok: true, diasComDado: base.length, ppph, meta, horas, pessoas: Math.ceil(meta / (ppph * horas)) };
}

// ── datas ─────────────────────────────────────────────

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(iso: string, n: number): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function listDays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export type Periodo = "semana" | "semana_passada" | "mes";

/** Período até hoje (dias futuros não entram). */
export function rangeDoPeriodo(p: Periodo, hoje: string): { from: string; to: string } {
  const d = parseIso(hoje);
  const dow = (d.getDay() + 6) % 7; // 0 = segunda
  const segunda = addDays(hoje, -dow);
  if (p === "semana") return { from: segunda, to: hoje };
  if (p === "semana_passada") return { from: addDays(segunda, -7), to: addDays(segunda, -1) };
  return { from: `${hoje.slice(0, 7)}-01`, to: hoje };
}
