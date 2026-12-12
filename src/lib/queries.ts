import { supabase } from "@/integrations/supabase/client";

export type Area = {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  mode: 'production' | 'tasks';
  /** QTD CLB e itens do dia lançados por estação (ex.: Montagem). */
  por_posto?: boolean;
};

export type PrototypeTask = {
  id: string;
  area_id: string;
  task_date: string;
  description: string;
  status: 'nao_feito' | 'incompleto' | 'feito';
  observation: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
};
export type Machine = {
  id: string;
  area_id: string;
  name: string;
  sort_order: number;
  /** Máquina no CODI (contagem automática / status). */
  codi_maquina_id?: number | null;
  /** Subsetor dentro da área (ex.: Marcenaria → "Tampo Professor"). Ver lib/subsetores.ts. */
  subsetor?: string | null;
};
export type Goal = { id: string; machine_id: string; goal_date: string; goal: number };
export type Operator = { id: string; machine_id: string; log_date: string; operator_name: string };
export type Entry = {
  id: string;
  machine_id: string;
  entry_date: string;
  hour_slot: number;
  quantity: number;
  observation: string | null;
  /** 'codi' = lançado sozinho pela contagem do CODI; 'manual' = líder. */
  origem?: "codi" | "manual";
  /** O que o CODI contou nessa hora (pra comparar quando o líder corrigiu). */
  qtd_codi?: number | null;
};

export async function fetchAreas(): Promise<Area[]> {
  const { data, error } = await supabase
    .from("areas")
    .select("*")
    .order("sort_order");
  if (error) throw error;
  return data as Area[];
}

export async function fetchMachines(areaIds?: string[]): Promise<Machine[]> {
  let q = supabase.from("machines").select("*").order("sort_order");
  if (areaIds && areaIds.length) q = q.in("area_id", areaIds);
  const { data, error } = await q;
  if (error) throw error;
  return data as Machine[];
}

export async function fetchGoalsForDate(date: string, machineIds?: string[]): Promise<Goal[]> {
  let q = supabase.from("production_goals").select("*").eq("goal_date", date);
  if (machineIds && machineIds.length) q = q.in("machine_id", machineIds);
  const { data, error } = await q;
  if (error) throw error;
  return data as Goal[];
}

export async function fetchGoalsRange(from: string, to: string, machineIds?: string[]): Promise<Goal[]> {
  let q = supabase
    .from("production_goals")
    .select("*")
    .gte("goal_date", from)
    .lte("goal_date", to);
  if (machineIds && machineIds.length) q = q.in("machine_id", machineIds);
  const { data, error } = await q;
  if (error) throw error;
  return data as Goal[];
}

export async function fetchOperatorsForDate(date: string, machineIds?: string[]): Promise<Operator[]> {
  let q = supabase.from("machine_operators").select("*").eq("log_date", date);
  if (machineIds && machineIds.length) q = q.in("machine_id", machineIds);
  const { data, error } = await q;
  if (error) throw error;
  return data as Operator[];
}

export async function fetchOperatorsRange(from: string, to: string, machineIds?: string[]): Promise<Operator[]> {
  let q = supabase
    .from("machine_operators")
    .select("*")
    .gte("log_date", from)
    .lte("log_date", to);
  if (machineIds && machineIds.length) q = q.in("machine_id", machineIds);
  const { data, error } = await q;
  if (error) throw error;
  return data as Operator[];
}

export async function fetchEntriesForDate(date: string, machineIds?: string[]): Promise<Entry[]> {
  let q = supabase.from("production_entries").select("*").eq("entry_date", date);
  if (machineIds && machineIds.length) q = q.in("machine_id", machineIds);
  const { data, error } = await q;
  if (error) throw error;
  return data as Entry[];
}

export async function fetchEntriesRange(from: string, to: string, machineIds?: string[]): Promise<Entry[]> {
  let q = supabase
    .from("production_entries")
    .select("*")
    .gte("entry_date", from)
    .lte("entry_date", to);
  if (machineIds && machineIds.length) q = q.in("machine_id", machineIds);
  const { data, error } = await q;
  if (error) throw error;
  return data as Entry[];
}

export async function upsertGoal(machine_id: string, goal_date: string, goal: number, user_id: string) {
  const { error } = await supabase
    .from("production_goals")
    .upsert(
      { machine_id, goal_date, goal, created_by: user_id, updated_at: new Date().toISOString() },
      { onConflict: "machine_id,goal_date" },
    );
  if (error) throw error;
}

export async function upsertOperator(machine_id: string, log_date: string, operator_name: string) {
  const { error } = await supabase
    .from("machine_operators")
    .upsert(
      { machine_id, log_date, operator_name, updated_at: new Date().toISOString() },
      { onConflict: "machine_id,log_date" },
    );
  if (error) throw error;
}

/**
 * Substitui o conjunto de operadores de uma máquina em um dia específico
 * pela lista informada (multi-seleção). Remove todos os registros do dia
 * e insere os novos.
 */
export async function setOperatorsForDate(
  machine_id: string,
  log_date: string,
  operator_names: string[],
) {
  const cleaned = Array.from(
    new Set(
      operator_names
        .map((n) => (n ?? "").trim())
        .filter((n) => n.length > 0),
    ),
  );

  const { error: delErr } = await supabase
    .from("machine_operators")
    .delete()
    .eq("machine_id", machine_id)
    .eq("log_date", log_date);
  if (delErr) throw delErr;

  if (cleaned.length === 0) return;

  const rows = cleaned.map((operator_name) => ({
    machine_id,
    log_date,
    operator_name,
    updated_at: new Date().toISOString(),
  }));
  const { error: insErr } = await supabase.from("machine_operators").insert(rows);
  if (insErr) throw insErr;
}

// ============================================================
// Colaboradores (cadastro por área, gerenciado pelo líder/PCP)
// ============================================================
export type Collaborator = {
  id: string;
  area_id: string;
  name: string;
  active: boolean;
};

export async function fetchCollaborators(areaIds?: string[]): Promise<Collaborator[]> {
  let q = supabase
    .from("collaborators")
    .select("id,area_id,name,active")
    .order("name");
  if (areaIds && areaIds.length) q = q.in("area_id", areaIds);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Collaborator[];
}

export async function createCollaborator(area_id: string, name: string) {
  const { error } = await supabase
    .from("collaborators")
    .insert({ area_id, name: name.trim() });
  if (error) throw error;
}

export async function updateCollaborator(
  id: string,
  changes: Partial<Pick<Collaborator, "name" | "active">>,
) {
  const patch: { name?: string; active?: boolean; updated_at: string } = {
    updated_at: new Date().toISOString(),
  };
  if (changes.name !== undefined) patch.name = changes.name.trim();
  if (changes.active !== undefined) patch.active = changes.active;
  const { error } = await supabase.from("collaborators").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteCollaborator(id: string) {
  const { error } = await supabase.from("collaborators").delete().eq("id", id);
  if (error) throw error;
}

export async function upsertEntry(
  machine_id: string,
  entry_date: string,
  hour_slot: number,
  quantity: number,
  observation: string | null,
  user_id: string,
) {
  const { error } = await supabase
    .from("production_entries")
    .upsert(
      {
        machine_id,
        entry_date,
        hour_slot,
        quantity,
        observation,
        created_by: user_id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "machine_id,entry_date,hour_slot" },
    );
  if (error) throw error;
}

/** Apaga um lançamento (volta o slot pro estado "sem apontamento" — mostra "—" de novo). */
export async function deleteEntry(machine_id: string, entry_date: string, hour_slot: number) {
  const { error } = await supabase
    .from("production_entries")
    .delete()
    .eq("machine_id", machine_id)
    .eq("entry_date", entry_date)
    .eq("hour_slot", hour_slot);
  if (error) throw error;
}

export type OvertimeDay = { id: string; day: string; enabled: boolean };

export async function fetchOvertime(date: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("overtime_days")
    .select("enabled")
    .eq("day", date)
    .maybeSingle();
  if (error) throw error;
  return !!data?.enabled;
}

export async function setOvertime(date: string, enabled: boolean, user_id: string) {
  const { error } = await supabase
    .from("overtime_days")
    .upsert(
      { day: date, enabled, created_by: user_id, updated_at: new Date().toISOString() },
      { onConflict: "day" },
    );
  if (error) throw error;
}

export type MetaJustification = {
  id: string;
  machine_id: string;
  justification_date: string;
  justification: string;
};

export async function fetchJustificationsForDate(
  date: string,
  machineIds?: string[],
): Promise<MetaJustification[]> {
  let q = supabase
    .from("meta_justifications")
    .select("id,machine_id,justification_date,justification")
    .eq("justification_date", date);
  if (machineIds && machineIds.length) q = q.in("machine_id", machineIds);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as MetaJustification[];
}

export async function upsertJustification(
  machine_id: string,
  justification_date: string,
  justification: string,
  user_id: string,
) {
  const { error } = await supabase
    .from("meta_justifications")
    .upsert(
      {
        machine_id,
        justification_date,
        justification,
        created_by: user_id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "machine_id,justification_date" },
    );
  if (error) throw error;
}

// ============================================================
// Prototype Tasks (áreas mode='tasks', ex: Prototipagem)
// ============================================================

export async function fetchPrototypeTasks(areaIds: string[], date: string): Promise<PrototypeTask[]> {
  const { data, error } = await supabase
    .from("prototype_tasks")
    .select("*")
    .in("area_id", areaIds)
    .eq("task_date", date)
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as PrototypeTask[];
}

export async function createPrototypeTask(
  area_id: string,
  task_date: string,
  description: string,
  user_id: string,
): Promise<void> {
  const { error } = await supabase
    .from("prototype_tasks")
    .insert({ area_id, task_date, description: description.trim(), created_by: user_id });
  if (error) throw error;
}

export async function updatePrototypeTaskStatus(
  id: string,
  status: 'nao_feito' | 'incompleto' | 'feito',
  observation: string | null,
  user_id: string,
): Promise<void> {
  const { error } = await supabase
    .from("prototype_tasks")
    .update({ status, observation: observation?.trim() || null, updated_by: user_id, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function deletePrototypeTask(id: string): Promise<void> {
  const { error } = await supabase.from("prototype_tasks").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchLeadersByArea(): Promise<Record<string, string[]>> {
  // Get all 'lider' role users
  const { data: roles, error: rolesErr } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("role", "lider");
  if (rolesErr) throw rolesErr;
  const liderIds = (roles ?? []).map((r) => r.user_id);
  if (liderIds.length === 0) return {};

  const [{ data: areasLink, error: aErr }, { data: profiles, error: pErr }] = await Promise.all([
    supabase.from("user_areas").select("user_id,area_id").in("user_id", liderIds),
    supabase.from("profiles").select("id,full_name,email").in("id", liderIds),
  ]);
  if (aErr) throw aErr;
  if (pErr) throw pErr;

  const nameById = new Map<string, string>();
  (profiles ?? []).forEach((p) => {
    nameById.set(p.id, (p.full_name?.trim() || p.email || "—") as string);
  });

  const byArea: Record<string, string[]> = {};
  (areasLink ?? []).forEach((row) => {
    const name = nameById.get(row.user_id);
    if (!name) return;
    if (!byArea[row.area_id]) byArea[row.area_id] = [];
    if (!byArea[row.area_id].includes(name)) byArea[row.area_id].push(name);
  });
  return byArea;
}
// ──────────────────────────────────────────────────────────
// Pessoas (QTD CLB) e itens por setor/dia, informados pelo PCP nas Metas.
// Tabelas: fabrill.area_day_people, fabrill.plano_itens e fabrill.item_corridas
// (erp/migracao/fabrill_setor_pessoas_itens.sql).
// ──────────────────────────────────────────────────────────

/** machine_id vazio = setor todo; preenchido = estação (setores com por_posto). */
export type AreaDayPeople = { id: string; area_id: string; day: string; machine_id: string | null; people: number };
/** Plano do PCP: quais itens e quanto no dia (machine_id só em setor por estação). */
export type PlanoItem = {
  id: string;
  area_id: string;
  machine_id: string | null;
  day: string;
  item_id: string;
  quantidade: number;
};
export type PlanoItemInput = { item_id: string; quantidade: number };

/**
 * Item iniciado pelo líder numa máquina. start_slot/end_slot = índices de time-slots.ts
 * (0 = 08h ... 10 = 19h). end_slot vazio = rodando. qtd_ultima_hora = peças deste item
 * na hora em que acabou, quando outro item começou na mesma hora.
 */
export type Corrida = {
  id: string;
  machine_id: string;
  day: string;
  item_id: string;
  start_slot: number;
  end_slot: number | null;
  qtd_ultima_hora: number | null;
  fora_do_plano: boolean;
};

/** Item do cadastro (fabrill.items). code_key = chave sem duplicata (ver itemKey). */
export type Item = { id: string; code: string; description: string | null; code_key: string };

/**
 * Chave para comparar itens: ignora maiúscula, espaço, traço, acento e zero à esquerda.
 * CJA-01, cja 1, Cja-001 → "cja1". Igual à fabrill.item_key do banco.
 */
export function itemKey(code: string): string {
  return code
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .replace(/(^|[^0-9])0+(?=[0-9])/g, "$1");
}

export async function fetchItems(): Promise<Item[]> {
  const { data, error } = await supabase
    .from("items")
    .select("id, code, description, code_key")
    .order("code");
  if (error) throw error;
  return (data ?? []) as Item[];
}

function erroItem(e: { code?: string; message?: string }): Error {
  if (e.code === "23505") return new Error("Já existe um item com esse código (mesmo escrito de outro jeito).");
  return new Error(e.message ?? "Erro ao salvar item");
}

export async function createItem(code: string, description: string | null): Promise<Item> {
  const { data, error } = await supabase
    .from("items")
    .insert({ code: code.trim(), description: description?.trim() || null })
    .select("id, code, description, code_key")
    .single();
  if (error) throw erroItem(error);
  return data as Item;
}

export async function updateItem(id: string, code: string, description: string | null) {
  const { error } = await supabase
    .from("items")
    .update({ code: code.trim(), description: description?.trim() || null })
    .eq("id", id);
  if (error) throw erroItem(error);
}

/** Apaga um item que nunca foi usado (só admin). Item já usado: o banco bloqueia; use Juntar. */
export async function deleteItem(id: string) {
  const { error } = await supabase.from("items").delete().eq("id", id);
  if (error) {
    if (error.code === "23503") throw new Error("Esse item já foi usado nas Metas. Use Juntar para passar o histórico para outro item.");
    throw error;
  }
}

/** Junta o item "de" no item "para" (só admin). Devolve quantos lançamentos mudaram. */
export async function mergeItems(de: string, para: string): Promise<number> {
  const { data, error } = await supabase.rpc("merge_items", { p_de: de, p_para: para });
  if (error) throw error;
  return (data as number) ?? 0;
}

/** Quantas vezes cada item já foi usado (no plano do PCP e iniciado pelo líder). */
export async function fetchItemUsage(): Promise<Map<string, number>> {
  const [plano, corridas] = await Promise.all([
    fetchAllPages<{ item_id: string }>((a, b) => supabase.from("plano_itens").select("item_id").order("id").range(a, b)),
    fetchAllPages<{ item_id: string }>((a, b) => supabase.from("item_corridas").select("item_id").order("id").range(a, b)),
  ]);
  const m = new Map<string, number>();
  for (const r of [...plano, ...corridas]) m.set(r.item_id, (m.get(r.item_id) ?? 0) + 1);
  return m;
}

const PAGE = 1000;

/** Busca todas as linhas, de 1000 em 1000 (a API devolve no máximo 1000 por vez). */
async function fetchAllPages<T>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export async function fetchAreaDayPeopleRange(from: string, to: string): Promise<AreaDayPeople[]> {
  return fetchAllPages<AreaDayPeople>((a, b) =>
    supabase
      .from("area_day_people")
      .select("id, area_id, day, machine_id, people")
      .gte("day", from)
      .lte("day", to)
      .order("day")
      .order("id")
      .range(a, b),
  );
}

export async function fetchPlanoRange(from: string, to: string): Promise<PlanoItem[]> {
  return fetchAllPages<PlanoItem>((a, b) =>
    supabase
      .from("plano_itens")
      .select("id, area_id, machine_id, day, item_id, quantidade")
      .gte("day", from)
      .lte("day", to)
      .order("day")
      .order("created_at")
      .order("id")
      .range(a, b),
  );
}

export async function fetchCorridasRange(from: string, to: string, machineIds?: string[]): Promise<Corrida[]> {
  if (machineIds && !machineIds.length) return [];
  return fetchAllPages<Corrida>((a, b) => {
    let q = supabase
      .from("item_corridas")
      .select("id, machine_id, day, item_id, start_slot, end_slot, qtd_ultima_hora, fora_do_plano")
      .gte("day", from)
      .lte("day", to);
    if (machineIds) q = q.in("machine_id", machineIds);
    return q.order("day").order("start_slot").order("created_at").order("id").range(a, b);
  });
}

/** Grava a QTD CLB do setor (ou da estação) no dia. null = apaga. */
export async function saveAreaDayPeople(
  area_id: string,
  day: string,
  machine_id: string | null,
  people: number | null,
) {
  let del = supabase.from("area_day_people").delete().eq("area_id", area_id).eq("day", day);
  del = machine_id ? del.eq("machine_id", machine_id) : del.is("machine_id", null);
  const { error: delErr } = await del;
  if (delErr) throw delErr;
  if (people === null) return;
  const { error } = await supabase.from("area_day_people").insert({ area_id, day, machine_id, people });
  if (error) throw error;
}

/** Troca o plano do setor (ou da estação) no dia pela lista informada. */
export async function savePlano(
  area_id: string,
  day: string,
  machine_id: string | null,
  items: PlanoItemInput[],
) {
  let del = supabase.from("plano_itens").delete().eq("area_id", area_id).eq("day", day);
  del = machine_id ? del.eq("machine_id", machine_id) : del.is("machine_id", null);
  const { error: delErr } = await del;
  if (delErr) throw delErr;
  const rows = items.filter((i) => !!i.item_id).map((i) => ({ area_id, day, machine_id, ...i }));
  if (!rows.length) return;
  const { error } = await supabase.from("plano_itens").insert(rows);
  if (error) {
    if (error.code === "23505") throw new Error("O mesmo item está 2 vezes no plano. Junte numa linha só.");
    throw error;
  }
}

function erroCorrida(e: { code?: string; message?: string }): Error {
  if (e.code === "23505") return new Error("Essa máquina já tem um item rodando. Finalize ou troque antes.");
  return new Error(e.message ?? "Erro ao salvar o item");
}

/** Líder inicia um item na máquina, a partir de uma hora. */
export async function iniciarCorrida(
  machine_id: string,
  day: string,
  item_id: string,
  start_slot: number,
  fora_do_plano: boolean,
) {
  const { error } = await supabase
    .from("item_corridas")
    .insert({ machine_id, day, item_id, start_slot, fora_do_plano });
  if (error) throw erroCorrida(error);
}

/** Líder finaliza o item rodando na hora informada. */
export async function finalizarCorrida(id: string, end_slot: number) {
  const { error } = await supabase
    .from("item_corridas")
    .update({ end_slot, qtd_ultima_hora: null })
    .eq("id", id);
  if (error) throw erroCorrida(error);
}

/**
 * Troca de item na mesma hora: finaliza o atual na hora da troca, dizendo quantas peças
 * dele saíram naquela hora, e inicia o novo na mesma hora (o resto da hora vai para ele).
 */
export async function trocarCorrida(
  atual: Corrida,
  slot: number,
  qtd_ultima_hora: number,
  novo: { item_id: string; fora_do_plano: boolean },
) {
  const { error } = await supabase
    .from("item_corridas")
    .update({ end_slot: slot, qtd_ultima_hora })
    .eq("id", atual.id);
  if (error) throw erroCorrida(error);
  await iniciarCorrida(atual.machine_id, atual.day, novo.item_id, slot, novo.fora_do_plano);
}

/** Peças do item finalizado na hora em que outro item começou (o resto vai para o novo). */
export async function definirQtdUltimaHora(id: string, qtd: number | null) {
  const { error } = await supabase.from("item_corridas").update({ qtd_ultima_hora: qtd }).eq("id", id);
  if (error) throw erroCorrida(error);
}

/** Apaga um item iniciado por engano. */
export async function excluirCorrida(id: string) {
  const { error } = await supabase.from("item_corridas").delete().eq("id", id);
  if (error) throw error;
}

/** Dias com hora extra ligada no período. */
export async function fetchOvertimeRange(from: string, to: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("overtime_days")
    .select("day, enabled")
    .gte("day", from)
    .lte("day", to);
  if (error) throw error;
  return new Set(((data ?? []) as { day: string; enabled: boolean }[]).filter((d) => d.enabled).map((d) => d.day));
}

/** Lançamentos do período, todas as páginas (o fetchEntriesRange para em 1000 linhas). */
export async function fetchEntriesRangeAll(from: string, to: string, machineIds: string[]): Promise<Entry[]> {
  if (!machineIds.length) return [];
  return fetchAllPages<Entry>((a, b) =>
    supabase
      .from("production_entries")
      .select("id, machine_id, entry_date, hour_slot, quantity, observation, origem, qtd_codi")
      .gte("entry_date", from)
      .lte("entry_date", to)
      .in("machine_id", machineIds)
      .order("entry_date")
      .order("id")
      .range(a, b),
  );
}

/**
 * Produção somada por máquina e dia (view fabrill.v_producao_dia), todas as páginas.
 * Volta no formato de Entry (hour_slot 0) para usar nas mesmas contas.
 */
export async function fetchProducaoDiaAll(from: string, to: string, machineIds: string[]): Promise<Entry[]> {
  if (!machineIds.length) return [];
  const rows = await fetchAllPages<{ machine_id: string; entry_date: string; quantity: number }>((a, b) =>
    supabase
      .from("v_producao_dia")
      .select("machine_id, entry_date, quantity")
      .gte("entry_date", from)
      .lte("entry_date", to)
      .in("machine_id", machineIds)
      .order("entry_date")
      .order("machine_id")
      .range(a, b),
  );
  return rows.map((r) => ({
    id: `${r.machine_id}|${r.entry_date}`,
    machine_id: r.machine_id,
    entry_date: r.entry_date,
    hour_slot: 0,
    quantity: r.quantity,
    observation: null,
  }));
}

/** Metas do período, todas as páginas. */
export async function fetchGoalsRangeAll(from: string, to: string, machineIds: string[]): Promise<Goal[]> {
  if (!machineIds.length) return [];
  return fetchAllPages<Goal>((a, b) =>
    supabase
      .from("production_goals")
      .select("id, machine_id, goal_date, goal")
      .gte("goal_date", from)
      .lte("goal_date", to)
      .in("machine_id", machineIds)
      .order("goal_date")
      .order("id")
      .range(a, b),
  );
}
