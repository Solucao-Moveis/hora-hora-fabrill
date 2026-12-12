/**
 * Contas do Dev Dashboard: produtividade por dia, por pessoa e por item.
 * Usa as mesmas regras de meta do Dashboard (time-slots.ts), para os números baterem.
 */
import type { AreaDayItem, Entry, Goal, Machine } from "@/lib/queries";
import { ALL_TIME_SLOTS, effectiveDayGoal, expectedForSlot, getGoalTimeSlots } from "@/lib/time-slots";

/** Mínimo de dias com pessoas para mostrar a previsão. */
export const MIN_DIAS_PREVISAO = 5;
/** Item usado quando a hora não tem item marcado pelo PCP. */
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
  item: string;
  produzido: number;
  /** Horas marcadas para o item (soma dos dias). */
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
  items: AreaDayItem[];
  /** id do item → nome para mostrar (código do cadastro). */
  itemNames?: Map<string, string>;
};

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
 * Produção de cada hora vai para o item que o PCP marcou naquela hora.
 * Item de estação vale só para a produção dela; item do setor vale para todas.
 * Pessoas do item: as da estação (item de estação) ou as do setor (item do setor).
 */
export function calcularItens({ days, machines, entries, people, items, itemNames }: Entrada): ItemProd[] {
  const ids = new Set(machines.map((m) => m.id));
  const acc = new Map<string, ItemProd & { diasSet: Set<string>; horasVistas: Set<string> }>();
  const get = (k: string, nome: string) => {
    let it = acc.get(k);
    if (!it) {
      it = {
        item: nome,
        produzido: 0,
        horas: 0,
        pessoaHoras: 0,
        produzidoComPessoas: 0,
        dias: 0,
        porHora: null,
        ppph: null,
        diasSet: new Set(),
        horasVistas: new Set(),
      };
      acc.set(k, it);
    }
    return it;
  };

  for (const day of days) {
    const itensDia = items.filter((i) => i.day === day && i.item_id);
    const pessoasSetor = pessoasDoDia(day, ids, people);
    const qtd = new Map<string, number>(); // "machine|slot" → peças
    for (const e of entries) {
      if (e.entry_date !== day || !ids.has(e.machine_id)) continue;
      const k = `${e.machine_id}|${e.hour_slot}`;
      qtd.set(k, (qtd.get(k) ?? 0) + e.quantity);
    }
    for (const m of machines) {
      const pessoasEstacao = pessoasDoDia(day, new Set([m.id]), people.filter((p) => p.machine_id));
      for (const slot of ALL_TIME_SLOTS) {
        const cobre = (i: AreaDayItem) => slot.index >= i.start_slot && slot.index <= i.end_slot;
        const daEstacao = itensDia.find((i) => i.machine_id === m.id && cobre(i));
        const doSetor = itensDia.find((i) => !i.machine_id && cobre(i));
        const marcado = daEstacao ?? doSetor;
        const q = qtd.get(`${m.id}|${slot.index}`) ?? 0;
        if (!marcado) {
          if (q !== 0) {
            const it = get("__sem__", SEM_ITEM);
            it.produzido += q;
            it.diasSet.add(day);
          }
          continue;
        }
        const it = get(marcado.item_id!, itemNames?.get(marcado.item_id!) ?? "(item removido)");
        const pessoas = daEstacao ? pessoasEstacao : pessoasSetor;
        // a hora conta uma vez por item: por estação (item de estação) ou pelo setor
        const chaveHora = `${day}|${slot.index}|${daEstacao ? m.id : "setor"}`;
        it.produzido += q;
        it.diasSet.add(day);
        if (pessoas && pessoas > 0) it.produzidoComPessoas += q;
        if (!it.horasVistas.has(chaveHora)) {
          it.horasVistas.add(chaveHora);
          it.horas += slot.minutes / 60;
          if (pessoas && pessoas > 0) it.pessoaHoras += pessoas * (slot.minutes / 60);
        }
      }
    }
  }

  return [...acc.values()]
    .map(({ diasSet, horasVistas: _h, ...it }) => ({
      ...it,
      dias: diasSet.size,
      porHora: it.item !== SEM_ITEM && it.horas > 0 ? it.produzido / it.horas : null,
      ppph: it.pessoaHoras > 0 ? it.produzidoComPessoas / it.pessoaHoras : null,
    }))
    .sort((a, b) => {
      if (a.item === SEM_ITEM) return 1;
      if (b.item === SEM_ITEM) return -1;
      return b.produzido - a.produzido;
    });
}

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
};

export function resumir(dias: DiaProd[]): Resumo {
  const comMeta = dias.filter((d) => d.meta > 0);
  const comPessoas = dias.filter((d) => d.pessoas && d.pessoas > 0 && d.produzido > 0);
  const pessoaHoras = comPessoas.reduce((s, d) => s + d.pessoas! * d.horas, 0);
  const prodComPessoas = comPessoas.reduce((s, d) => s + d.produzido, 0);
  return {
    diasComMeta: comMeta.length,
    diasBatidos: comMeta.filter((d) => d.bateu).length,
    produzido: dias.reduce((s, d) => s + d.produzido, 0),
    metaTotal: comMeta.reduce((s, d) => s + d.meta, 0),
    mediaProduzido: comMeta.length ? comMeta.reduce((s, d) => s + d.produzido, 0) / comMeta.length : null,
    mediaMeta: comMeta.length ? comMeta.reduce((s, d) => s + d.meta, 0) / comMeta.length : null,
    mediaPessoas: comPessoas.length ? comPessoas.reduce((s, d) => s + d.pessoas!, 0) / comPessoas.length : null,
    ppph: pessoaHoras > 0 ? prodComPessoas / pessoaHoras : null,
    diasMetaErrada: comMeta.filter((d) => Math.abs(d.meta - d.metaPorHora) > 0.5),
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
