import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GitMerge, Package, Pencil, Search, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { deleteItem, fetchItems, fetchItemUsage, itemKey, mergeItems, updateItem, type Item } from "@/lib/queries";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/pcp/itens")({
  component: ItensPage,
});

function ItensPage() {
  const { isPcp, isAdmin } = useAuth();
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<Item | null>(null);
  const [juntando, setJuntando] = useState<Item | null>(null);

  const itemsQ = useQuery({ queryKey: ["items"], queryFn: fetchItems });
  const usoQ = useQuery({ queryKey: ["items", "uso"], queryFn: fetchItemUsage });

  const lista = useMemo(() => {
    const k = itemKey(busca);
    const t = busca.trim().toLowerCase();
    return (itemsQ.data ?? []).filter(
      (i) => !t || i.code_key.includes(k) || (i.description ?? "").toLowerCase().includes(t),
    );
  }, [itemsQ.data, busca]);

  if (!isPcp && !isAdmin) return <div>Acesso restrito ao PCP.</div>;

  const atualizar = () => qc.invalidateQueries({ queryKey: ["items"] });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Itens</h1>
          <p className="text-sm text-muted-foreground">
            Itens que o PCP escolhe nas Metas. Para cadastrar um novo, use "+ Novo item" na própria tela de Metas.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar item" className="pl-9" />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {itemsQ.isError ? (
            <p className="p-6 text-sm text-destructive">Não foi possível carregar os itens.</p>
          ) : !itemsQ.data ? (
            <p className="p-6 text-sm text-muted-foreground">Carregando…</p>
          ) : lista.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center text-sm text-muted-foreground">
              <Package className="h-8 w-8 opacity-40" />
              {busca ? "Nenhum item encontrado." : "Nenhum item cadastrado ainda."}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5 text-left font-medium">Código</th>
                  <th className="px-4 py-2.5 text-left font-medium">Descrição</th>
                  <th className="px-4 py-2.5 text-right font-medium">Usado</th>
                  {isAdmin && <th className="px-4 py-2.5" />}
                </tr>
              </thead>
              <tbody>
                {lista.map((it) => (
                  <tr key={it.id} className="border-b last:border-0">
                    <td className="px-4 py-2.5 font-semibold">{it.code}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{it.description ?? "—"}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                      {usoQ.data?.get(it.id) ?? 0}x
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" className="h-8" onClick={() => setEditando(it)}>
                            <Pencil className="h-3.5 w-3.5" /> Renomear
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8"
                            disabled={(itemsQ.data?.length ?? 0) < 2}
                            onClick={() => setJuntando(it)}
                          >
                            <GitMerge className="h-3.5 w-3.5" /> Juntar
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-muted-foreground hover:text-destructive"
                            disabled={!usoQ.data || (usoQ.data.get(it.id) ?? 0) > 0}
                            title={
                              (usoQ.data?.get(it.id) ?? 0) > 0
                                ? "Já foi usado nas Metas. Use Juntar para não perder o histórico."
                                : "Apagar item"
                            }
                            onClick={async () => {
                              if (!confirm(`Apagar o item ${it.code}?`)) return;
                              try {
                                await deleteItem(it.id);
                                toast.success(`Item ${it.code} apagado`);
                                atualizar();
                              } catch (e: unknown) {
                                toast.error((e as { message?: string }).message ?? "Erro ao apagar");
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Apagar
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {editando && (
        <RenomearDialog item={editando} onClose={() => setEditando(null)} onSaved={atualizar} />
      )}
      {juntando && (
        <JuntarDialog
          item={juntando}
          itens={itemsQ.data ?? []}
          uso={usoQ.data}
          onClose={() => setJuntando(null)}
          onSaved={atualizar}
        />
      )}
    </div>
  );
}

function RenomearDialog({ item, onClose, onSaved }: { item: Item; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(item.code);
  const [desc, setDesc] = useState(item.description ?? "");
  const [salvando, setSalvando] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Renomear item</DialogTitle>
          <DialogDescription>O histórico continua ligado ao item. Só o nome muda.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ren-codigo">Código</Label>
            <Input id="ren-codigo" value={code} maxLength={60} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ren-desc">Descrição</Label>
            <Input id="ren-desc" value={desc} maxLength={160} onChange={(e) => setDesc(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!itemKey(code) || salvando}
            onClick={async () => {
              setSalvando(true);
              try {
                await updateItem(item.id, code, desc || null);
                toast.success("Item atualizado");
                onSaved();
                onClose();
              } catch (e: unknown) {
                toast.error((e as { message?: string }).message ?? "Erro ao salvar");
              } finally {
                setSalvando(false);
              }
            }}
          >
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function JuntarDialog({
  item,
  itens,
  uso,
  onClose,
  onSaved,
}: {
  item: Item;
  itens: Item[];
  uso?: Map<string, number>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [destino, setDestino] = useState<string>("");
  const [salvando, setSalvando] = useState(false);
  const alvo = itens.find((i) => i.id === destino);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Juntar item duplicado</DialogTitle>
          <DialogDescription>
            Tudo que foi lançado em <strong>{item.code}</strong> ({uso?.get(item.id) ?? 0}x) passa para o item escolhido, e{" "}
            <strong>{item.code}</strong> é apagado. Não dá para desfazer.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Juntar em</Label>
          <Select value={destino} onValueChange={setDestino}>
            <SelectTrigger>
              <SelectValue placeholder="Escolha o item que fica" />
            </SelectTrigger>
            <SelectContent>
              {itens
                .filter((i) => i.id !== item.id)
                .map((i) => (
                  <SelectItem key={i.id} value={i.id}>
                    {i.code}
                    {i.description ? ` · ${i.description}` : ""}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={!alvo || salvando}
            onClick={async () => {
              if (!alvo) return;
              setSalvando(true);
              try {
                const n = await mergeItems(item.id, alvo.id);
                toast.success(`${item.code} juntado em ${alvo.code} (${n} lançamento${n === 1 ? "" : "s"})`);
                onSaved();
                onClose();
              } catch (e: unknown) {
                toast.error((e as { message?: string }).message ?? "Erro ao juntar");
              } finally {
                setSalvando(false);
              }
            }}
          >
            {salvando ? "Juntando..." : alvo ? `Juntar em ${alvo.code}` : "Juntar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
