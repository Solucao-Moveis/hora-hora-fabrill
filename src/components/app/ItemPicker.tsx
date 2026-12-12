import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Plus, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createItem, itemKey, type Item } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/** Escolhe um item do cadastro. Item novo só pelo "+ Novo item", que barra parecidos. */
export function ItemPicker({
  items,
  value,
  disabled,
  invalid,
  onChange,
  onCreated,
}: {
  items: Item[];
  value: string | null;
  disabled?: boolean;
  invalid?: boolean;
  onChange: (id: string) => void;
  /** Sem esta função, some o "+ Novo item" (ex.: líder, que não cadastra item). */
  onCreated?: (item: Item) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busca, setBusca] = useState("");
  const [novoAberto, setNovoAberto] = useState(false);
  const atual = items.find((i) => i.id === value);

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            disabled={disabled}
            className={cn(
              "h-9 min-w-[200px] flex-1 justify-between bg-card px-3 font-normal",
              !atual && "text-muted-foreground",
              invalid && "border-destructive",
            )}
          >
            <span className="truncate">
              {atual ? (
                <>
                  <span className="font-semibold text-foreground">{atual.code}</span>
                  {atual.description && <span className="text-muted-foreground"> · {atual.description}</span>}
                </>
              ) : (
                "Escolher item"
              )}
            </span>
            <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[320px] p-0" align="start">
          <Command
            filter={(val, search) => {
              const it = items.find((i) => i.id === val);
              if (!it) return 0;
              const k = itemKey(search);
              const texto = `${it.code} ${it.description ?? ""}`.toLowerCase();
              return it.code_key.includes(k) || texto.includes(search.toLowerCase()) ? 1 : 0;
            }}
          >
            <CommandInput placeholder="Buscar item..." value={busca} onValueChange={setBusca} />
            <CommandList>
              <CommandEmpty>Nenhum item encontrado.</CommandEmpty>
              <CommandGroup>
                {items.map((it) => (
                  <CommandItem
                    key={it.id}
                    value={it.id}
                    onSelect={() => {
                      onChange(it.id);
                      setOpen(false);
                      setBusca("");
                    }}
                  >
                    <Check className={cn("mr-2 h-3.5 w-3.5", value === it.id ? "opacity-100" : "opacity-0")} />
                    <span className="font-semibold">{it.code}</span>
                    {it.description && <span className="ml-1 truncate text-muted-foreground">· {it.description}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
            {onCreated && (
            <div className="border-t p-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start text-primary hover:text-primary"
                onClick={() => {
                  setOpen(false);
                  setNovoAberto(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Novo item
                {busca.trim() && <span className="ml-1 truncate text-muted-foreground">"{busca.trim()}"</span>}
              </Button>
            </div>
            )}
          </Command>
        </PopoverContent>
      </Popover>
      <NovoItemDialog
        open={novoAberto}
        onOpenChange={setNovoAberto}
        items={items}
        codigoInicial={busca.trim()}
        onUsar={(it) => {
          onChange(it.id);
          setNovoAberto(false);
          setBusca("");
        }}
        onCriado={(it) => {
          onCreated?.(it);
          onChange(it.id);
          setNovoAberto(false);
          setBusca("");
        }}
      />
    </>
  );
}

function NovoItemDialog({
  open,
  onOpenChange,
  items,
  codigoInicial,
  onUsar,
  onCriado,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  items: Item[];
  codigoInicial: string;
  onUsar: (it: Item) => void;
  onCriado: (it: Item) => void;
}) {
  const [code, setCode] = useState("");
  const [desc, setDesc] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [ultimoAberto, setUltimoAberto] = useState(false);
  if (open && !ultimoAberto) {
    setUltimoAberto(true);
    setCode(codigoInicial);
    setDesc("");
  } else if (!open && ultimoAberto) {
    setUltimoAberto(false);
  }

  const chave = itemKey(code);
  const igual = useMemo(() => (chave ? items.find((i) => i.code_key === chave) : undefined), [items, chave]);

  const salvar = async () => {
    if (!chave || igual) return;
    setSalvando(true);
    try {
      const it = await createItem(code, desc || null);
      toast.success(`Item ${it.code} cadastrado`);
      onCriado(it);
    } catch (e: unknown) {
      toast.error((e as { message?: string }).message ?? "Erro ao cadastrar item");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Novo item</DialogTitle>
          <DialogDescription>
            Cadastre uma vez e depois é só escolher na lista. O sistema não deixa repetir o mesmo código escrito de outro jeito.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="novo-item-codigo">Código</Label>
            <Input
              id="novo-item-codigo"
              value={code}
              maxLength={60}
              autoFocus
              placeholder="Ex.: CJA-01"
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  salvar();
                }
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="novo-item-desc">
              Descrição <span className="font-normal text-muted-foreground">(opcional)</span>
            </Label>
            <Input
              id="novo-item-desc"
              value={desc}
              maxLength={160}
              placeholder="Ex.: Conjunto aluno"
              onChange={(e) => setDesc(e.target.value)}
            />
          </div>
          {igual && (
            <div className="flex items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" />
              <div className="flex-1">
                <p>
                  Já existe <strong>{igual.code}</strong>
                  {igual.description && <span className="text-muted-foreground"> · {igual.description}</span>}. Quer usar esse?
                </p>
                <Button type="button" size="sm" className="mt-2 h-8" onClick={() => onUsar(igual)}>
                  Usar {igual.code}
                </Button>
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" disabled={!chave || !!igual || salvando} onClick={salvar}>
            {salvando ? "Salvando..." : "Cadastrar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
