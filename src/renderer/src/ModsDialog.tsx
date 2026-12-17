import { useEffect, useState } from 'react'
import { Download, Trash2, Package, Search, X } from 'lucide-react'
import type { InstalledMod, Instance, ModHit } from '../../preload'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const errorMessage = (e: unknown): string => String(e).replace(/^Error: Error invoking remote method '\w+': (\w+: )?/, '')
const compact = new Intl.NumberFormat(undefined, { notation: 'compact' })
const label = (category: string): string => (category[0].toUpperCase() + category.slice(1)).replaceAll('-', ' ')
let categoriesCache: Promise<string[]> | undefined

function ModIcon({ url }: { url: string | null }): React.JSX.Element {
  return url ? (
    <img src={url} alt="" className="size-10 shrink-0 rounded-lg bg-muted object-cover" />
  ) : (
    <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
      <Package className="size-5" />
    </div>
  )
}

// Browse Modrinth for a fabric instance: install mods (with their dependencies) or remove installed ones
export function ModsDialog({
  instance,
  open,
  onOpenChange,
  onModsChange
}: {
  instance: Instance
  open: boolean
  onOpenChange: (open: boolean) => void
  onModsChange: (mods: InstalledMod[]) => void
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [categories, setCategories] = useState<string[]>([])
  const [hits, setHits] = useState<ModHit[] | null>(null)
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const installed = new Set(instance.mods.map((m) => m.projectId))

  useEffect(() => {
    if (!open) return
    categoriesCache ??= window.api.modCategories().catch((e) => {
      categoriesCache = undefined
      throw e
    })
    categoriesCache.then(setCategories, () => {})
  }, [open])

  useEffect(() => {
    if (!open) return
    let active = true
    setError(null)
    setHits(null)
    const timer = setTimeout(() => {
      window.api.modSearch(instance.id, query.trim(), category).then(
        (h) => active && setHits(h),
        (e) => active && setError(errorMessage(e))
      )
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [open, query, category, instance.id])

  const run = async (projectId: string, f: () => Promise<InstalledMod[]>): Promise<void> => {
    setBusy((b) => new Set(b).add(projectId))
    setError(null)
    try {
      onModsChange(await f())
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy((b) => {
        const next = new Set(b)
        next.delete(projectId)
        return next
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader className="flex-row items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
            <Package className="size-5" />
          </div>
          <div>
            <DialogTitle className="text-lg">Mods for {instance.name}</DialogTitle>
            <DialogDescription>
              Fabric {instance.loader?.version} · Minecraft {instance.version} · from Modrinth
            </DialogDescription>
          </div>
        </DialogHeader>

        {instance.mods.length > 0 && (
          <div className="grid min-w-0 gap-2">
            <h3 className="text-sm font-medium">Installed ({instance.mods.length})</h3>
            <div className="flex flex-wrap gap-1.5">
              {instance.mods.map((m) => (
                <span key={m.projectId} className="flex items-center gap-1 rounded-lg border bg-sidebar py-1 pr-1 pl-2.5 text-sm">
                  {m.title}
                  <button
                    title={`Remove ${m.title}`}
                    disabled={busy.has(m.projectId)}
                    onClick={() => run(m.projectId, () => window.api.modRemove(instance.id, m.projectId))}
                    className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50"
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="grid min-w-0 gap-2">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                className="h-9 pl-9"
                placeholder="Search Modrinth"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <Select value={category ?? 'all'} onValueChange={(v) => setCategory(v === 'all' ? null : v)}>
              <SelectTrigger className="h-9 w-40 shrink-0" aria-label="Category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {label(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {/* a plain scroller: ScrollArea's table-display viewport grows to its longest line and overflows the dialog */}
          <div className="h-[clamp(10rem,45vh,24rem)] min-w-0 overflow-y-auto overscroll-contain rounded-xl border bg-sidebar">
            <div className="flex flex-col p-1.5">
              {!hits && !error && <p className="p-3 text-muted-foreground">Searching…</p>}
              {hits && !hits.length && (
                <p className="p-3 text-muted-foreground">
                  No {category ? label(category).toLowerCase() + ' ' : ''}Fabric mods found for {instance.version}.
                </p>
              )}
              {hits?.map((h) => (
                <div key={h.project_id} className="flex items-center gap-3 rounded-lg p-2.5 hover:bg-muted">
                  <ModIcon url={h.icon_url} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {h.title} <span className="text-xs font-normal text-muted-foreground">by {h.author}</span>
                    </p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{h.description}</p>
                  </div>
                  <span
                    title={`${h.downloads.toLocaleString()} downloads`}
                    className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums"
                  >
                    <Download className="size-3" />
                    {compact.format(h.downloads)}
                  </span>
                  {installed.has(h.project_id) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy.has(h.project_id)}
                      onClick={() => run(h.project_id, () => window.api.modRemove(instance.id, h.project_id))}
                    >
                      <Trash2 /> {busy.has(h.project_id) ? 'Removing…' : 'Remove'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy.has(h.project_id)}
                      onClick={() => run(h.project_id, () => window.api.modInstall(instance.id, h.project_id))}
                    >
                      <Download /> {busy.has(h.project_id) ? 'Installing…' : 'Install'}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {error && <p role="alert" className="text-destructive wrap-anywhere">{error}</p>}
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
