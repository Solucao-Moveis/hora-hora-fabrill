/**
 * Subsetores dentro de um setor (ex.: Marcenaria → Tampo Professor / Mesa Cadeirante).
 * Cada linha de fabrill.machines com `subsetor` é uma OPERAÇÃO, com nome "Máquina · Operação".
 * Máquinas sem subsetor (todos os outros setores) se comportam como sempre.
 */
type ComSubsetor = { id: string; name: string; subsetor?: string | null };

/** Agrupa por subsetor, mantendo a ordem. Setor sem subsetores vira um grupo só, com subsetor null. */
export function agruparPorSubsetor<M extends ComSubsetor>(machines: M[]): { subsetor: string | null; machines: M[] }[] {
  const grupos = new Map<string | null, M[]>();
  for (const m of machines) {
    const k = m.subsetor?.trim() || null;
    const lista = grupos.get(k);
    if (lista) lista.push(m);
    else grupos.set(k, [m]);
  }
  return Array.from(grupos, ([subsetor, ms]) => ({ subsetor, machines: ms }));
}

/** Operação de subsetor só conta como "em uso" com meta ou lançamento no dia; as demais máquinas, sempre. */
export function filtroEmUso(
  goals: { machine_id: string; goal: number }[],
  entries: { machine_id: string }[],
): (m: ComSubsetor) => boolean {
  const usados = new Set<string>(entries.map((e) => e.machine_id));
  goals.forEach((g) => g.goal > 0 && usados.add(g.machine_id));
  return (m) => !m.subsetor || usados.has(m.id);
}

/** Quantas máquinas existem de fato (várias operações da mesma máquina contam uma vez). */
export function contarMaquinas(machines: ComSubsetor[]): number {
  return new Set(machines.map((m) => (m.subsetor ? `op:${m.name.split(" · ")[0]}` : m.id))).size;
}
