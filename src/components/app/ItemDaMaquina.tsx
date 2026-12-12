import { useState } from "react";
import { ArrowRightLeft, Play, Square, Trash2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ItemPicker } from "@/components/app/ItemPicker";
import {
  definirQtdUltimaHora,
  excluirCorrida,
  finalizarCorrida,
  iniciarCorrida,
  trocarCorrida,
  type Corrida,
  type Item,
} from "@/lib/queries";
import { formatDateBR, getApontamentoSlots, todayIso, type TimeSlot } from "@/lib/time-slots";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/** Item do plano do PCP para esta máquina, com o quanto já saiu hoje. */
export type PlanoDaMaquina = { item_id: string; quantidade: number; feito: number };

const OUTRO = "__outro__";

/** Hora atual como índice de slot (só para hoje). Almoço conta como 12h; depois do expediente, a última hora. */
function slotAgora(date: string, slots: TimeSlot[]): number {
  if (date !== todayIso()) return slots[0].index;
  const d = new Date();
  const agora = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (agora < slots[0].start) return slots[0].index;
  const dentro = slots.find((s) => s.start <= agora && agora < s.end);
  if (dentro) return dentro.index;
  const antes = slots.filter((s) => s.end <= agora);
  return (antes.at(-1) ?? slots[0]).index;
}

const labelDo = (slots: TimeSlot[], idx: number | null) =>
  idx === null ? "agora" : slots.find((s) => s.index === idx)?.label ?? `${idx}`;

export function ItemDaMaquina({
  machineId,
  date,
  corridas,
  anteriorAberta,
  plano,
  catalogo,
  onChanged,
}: {
  machineId: string;
  date: string;
  /** Itens desta máquina no dia, em ordem. */
  corridas: Corrida[];
  /** Item que ficou rodando num dia anterior (aviso de "continuar"). */
  anteriorAberta: Corrida | null;
  plano: PlanoDaMaquina[];
  catalogo: Item[];
  onChanged: () => void;
}) {
  const slots = getApontamentoSlots(date);
  const ultimoSlot = slots.at(-1)!.index;
  const nome = (id: string) => catalogo.find((c) => c.id === id)?.code ?? "(item removido)";
  const descricao = (id: string) => catalogo.find((c) => c.id === id)?.description ?? "";
  const rodando = corridas.find((c) => c.end_slot === null) ?? null;
  const fimUltima = Math.max(-1, ...corridas.filter((c) => c.end_slot !== null).map((c) => c.end_slot!));

  const [modo, setModo] = useState<null | "iniciar" | "trocar" | "finalizar">(null);
  const [escolha, setEscolha] = useState<string>("");
  const [outroId, setOutroId] = useState<string | null>(null);
  const [slot, setSlot] = useState<number>(0);
  const [qtd, setQtd] = useState<string>("");
  const [salvando, setSalvando] = useState(false);

  const itemEscolhido = escolha === OUTRO || plano.length === 0 ? outroId : escolha || null;
  const foraDoPlano = (id: string) => !plano.some((p) => p.item_id === id);

  // horas que dá para escolher em cada modo
  const minSlot =
    modo === "iniciar" ? Math.max(slots[0].index, fimUltima) : rodando ? rodando.start_slot : slots[0].index;
  const slotsValidos = slots.filter((s) => s.index >= minSlot);
  // ao iniciar na mesma hora em que outro item acabou: perguntar as peças do item anterior
  const acabouNaHora =
    modo === "iniciar" ? [...corridas].reverse().find((c) => c.end_slot !== null && c.end_slot === slot) ?? null : null;

  const abrir = (m: "iniciar" | "trocar" | "finalizar") => {
    const min = m === "iniciar" ? Math.max(slots[0].index, fimUltima) : rodando?.start_slot ?? slots[0].index;
    setSlot(Math.max(min, Math.min(slotAgora(date, slots), ultimoSlot)));
    setEscolha("");
    setOutroId(null);
    setQtd("");
    setModo(m);
  };

  const rodar = async (fn: () => Promise<void>, ok: string) => {
    setSalvando(true);
    try {
      await fn();
      toast.success(ok);
      setModo(null);
      onChanged();
    } catch (e: unknown) {
      toast.error((e as { message?: string }).message ?? "Erro ao salvar");
      onChanged(); // recarrega: pode ter gravado uma parte
    } finally {
      setSalvando(false);
    }
  };

  const lerQtd = (): number | null => {
    if (qtd.trim() === "") return null;
    const n = Math.round(Number(qtd));
    if (Number.isNaN(n) || n < 0) throw new Error("Quantidade de peças inválida.");
    return n;
  };

  const confirmar = () => {
    if (modo === "finalizar" && rodando) {
      return rodar(() => finalizarCorrida(rodando.id, slot), `${nome(rodando.item_id)} finalizado`);
    }
    if (!itemEscolhido) {
      toast.error("Escolha o item.");
      return;
    }
    const novo = { item_id: itemEscolhido, fora_do_plano: foraDoPlano(itemEscolhido) };
    if (modo === "iniciar") {
      return rodar(async () => {
        const n = lerQtd();
        if (acabouNaHora && n !== null) await definirQtdUltimaHora(acabouNaHora.id, n);
        await iniciarCorrida(machineId, date, novo.item_id, slot, novo.fora_do_plano);
      }, `${nome(novo.item_id)} iniciado`);
    }
    if (modo === "trocar" && rodando) {
      if (rodando.item_id === novo.item_id) {
        toast.error("Esse item já está rodando.");
        return;
      }
      return rodar(async () => {
        const n = lerQtd() ?? 0;
        if (n === 0 && slot > rodando.start_slot) {
          // trocou no começo da hora: o item anterior acaba na hora de antes
          await finalizarCorrida(rodando.id, slot - 1);
          await iniciarCorrida(machineId, date, novo.item_id, slot, novo.fora_do_plano);
        } else {
          await trocarCorrida(rodando, slot, n, novo);
        }
      }, `Trocado para ${nome(novo.item_id)}`);
    }
  };

  const continuarAnterior = (continuar: boolean) => {
    const a = anteriorAberta!;
    const fimDele = getApontamentoSlots(a.day).at(-1)!.index;
    return rodar(
      async () => {
        await finalizarCorrida(a.id, fimDele);
        if (continuar) await iniciarCorrida(machineId, date, a.item_id, slots[0].index, foraDoPlano(a.item_id));
      },
      continuar ? `${nome(a.item_id)} continua hoje` : `${nome(a.item_id)} encerrado no dia ${formatDateBR(a.day)}`,
    );
  };

  const remover = (c: Corrida) => {
    if (!confirm(`Apagar ${nome(c.item_id)} (${labelDo(slots, c.start_slot)} até ${labelDo(slots, c.end_slot)})?`)) return;
    rodar(() => excluirCorrida(c.id), "Item apagado");
  };

  const tituloModo =
    modo === "iniciar" ? "Iniciar item" : modo === "trocar" ? "Trocar de item" : "Finalizar item";

  return (
    <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
      {anteriorAberta && corridas.length === 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          <AlertCircle className="h-4 w-4 shrink-0 text-warning-foreground" />
          <span className="flex-1">
            No dia {formatDateBR(anteriorAberta.day)} a máquina terminou com{" "}
            <strong>{nome(anteriorAberta.item_id)}</strong> rodando. Continua com ele hoje?
          </span>
          <Button size="sm" className="h-8" disabled={salvando} onClick={() => continuarAnterior(true)}>
            Continuar
          </Button>
          <Button size="sm" variant="outline" className="h-8 bg-card" disabled={salvando} onClick={() => continuarAnterior(false)}>
            Não
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {rodando ? (
          <>
            <span className="flex items-center gap-2 text-sm">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" />
              </span>
              <span className="text-muted-foreground">Fazendo agora:</span>
              <strong title={descricao(rodando.item_id)}>{nome(rodando.item_id)}</strong>
              <span className="text-muted-foreground">· desde {labelDo(slots, rodando.start_slot)}</span>
              {rodando.fora_do_plano && plano.length > 0 && (
                <span className="rounded bg-warning/20 px-1.5 text-[10px] font-semibold uppercase text-warning-foreground">
                  fora do plano
                </span>
              )}
            </span>
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="outline" className="h-8 bg-card" onClick={() => abrir("trocar")}>
                <ArrowRightLeft className="h-3.5 w-3.5" /> Trocar
              </Button>
              <Button size="sm" variant="outline" className="h-8 bg-card" onClick={() => abrir("finalizar")}>
                <Square className="h-3.5 w-3.5" /> Finalizar
              </Button>
            </div>
          </>
        ) : (
          <>
            <span className="text-sm text-muted-foreground">Nenhum item rodando.</span>
            <Button size="sm" className="ml-auto h-8" onClick={() => abrir("iniciar")}>
              <Play className="h-3.5 w-3.5" /> Iniciar item
            </Button>
          </>
        )}
      </div>

      {plano.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold uppercase tracking-wide text-muted-foreground">Plano do dia:</span>
          {plano.map((p) => (
            <span
              key={p.item_id}
              title={descricao(p.item_id)}
              className={cn(
                "rounded-full border bg-card px-2 py-0.5 tabular-nums",
                p.feito >= p.quantidade && "border-success/50 bg-success/10",
              )}
            >
              <strong>{nome(p.item_id)}</strong> {p.feito}/{p.quantidade}
            </span>
          ))}
        </div>
      )}

      {corridas.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="font-semibold uppercase tracking-wide">Hoje:</span>
          {corridas.map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1 rounded border bg-card px-1.5 py-0.5">
              <strong className="text-foreground">{nome(c.item_id)}</strong>
              {labelDo(slots, c.start_slot)}–{labelDo(slots, c.end_slot)}
              <button
                type="button"
                title="Apagar (iniciado por engano)"
                onClick={() => remover(c)}
                className="rounded p-0.5 hover:text-destructive"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <Dialog open={modo !== null} onOpenChange={(o) => !o && setModo(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tituloModo}</DialogTitle>
            <DialogDescription>
              {modo === "finalizar" && rodando
                ? `Em que hora o ${nome(rodando.item_id)} acabou?`
                : modo === "trocar" && rodando
                  ? `Sai o ${nome(rodando.item_id)} e entra outro item.`
                  : "Escolha o item que a máquina começou a fazer."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {modo !== "finalizar" && (
              <div className="space-y-1.5">
                <Label>Item</Label>
                {plano.length > 0 && (
                  <select
                    value={escolha}
                    onChange={(e) => setEscolha(e.target.value)}
                    className="h-10 w-full rounded-md border bg-card px-3 text-sm"
                  >
                    <option value="">Escolher do plano do dia...</option>
                    {plano.map((p) => (
                      <option key={p.item_id} value={p.item_id}>
                        {nome(p.item_id)}
                        {descricao(p.item_id) ? ` · ${descricao(p.item_id)}` : ""} · faltam{" "}
                        {Math.max(0, p.quantidade - p.feito)}
                      </option>
                    ))}
                    <option value={OUTRO}>Outro item (fora do plano)</option>
                  </select>
                )}
                {(escolha === OUTRO || plano.length === 0) && (
                  <div className="space-y-1">
                    <ItemPicker items={catalogo} value={outroId} onChange={setOutroId} />
                    <p className="text-xs text-muted-foreground">
                      {plano.length === 0
                        ? "O PCP não planejou itens para hoje. Se o item não estiver na lista, peça ao PCP para cadastrar."
                        : "Vai ficar marcado como fora do plano. Se o item não estiver na lista, peça ao PCP para cadastrar."}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label>
                {modo === "iniciar" ? "Começou na hora" : modo === "trocar" ? "Trocou na hora" : "Acabou na hora"}
              </Label>
              <select
                value={slot}
                onChange={(e) => setSlot(Number(e.target.value))}
                className="h-10 w-full rounded-md border bg-card px-3 text-sm"
              >
                {slotsValidos.map((s) => (
                  <option key={s.index} value={s.index}>
                    {s.label} ({s.start} às {s.end})
                  </option>
                ))}
              </select>
            </div>

            {(modo === "trocar" || acabouNaHora) && (
              <div className="space-y-1.5">
                <Label>
                  Quantas peças do {nome((modo === "trocar" ? rodando : acabouNaHora)!.item_id)} saíram nessa hora?
                </Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder="0"
                  value={qtd}
                  onChange={(e) => setQtd(e.target.value)}
                  className="h-10"
                />
                <p className="text-xs text-muted-foreground">
                  O resto da hora vai para o item novo. Se trocou no começo da hora, deixe 0.
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setModo(null)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={confirmar} disabled={salvando || (modo !== "finalizar" && !itemEscolhido)}>
              {salvando ? "Salvando..." : tituloModo}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
