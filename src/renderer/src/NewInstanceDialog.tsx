import { useEffect, useState } from 'react'
import { Box, Check, ChevronLeft, Search } from 'lucide-react'
import type { LoaderType, McVersion } from '../../preload'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

const rtf = new Intl.RelativeTimeFormat(undefined)
const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365],
  ['month', 30],
  ['week', 7],
  ['day', 1]
]
// "today", "2 days ago", "3 weeks ago", "4 months ago"...
const ago = (time: string): string => {
  const days = Math.floor((Date.now() - new Date(time).getTime()) / 86_400_000)
  if (days < 1) return 'today'
  const [unit, size] = units.find(([, size]) => days >= size)!
  return rtf.format(-Math.floor(days / size), unit)
}
// the major release a version belongs to: 26 for 26.4.1 (year-based numbering), 1.21 for 1.21.4;
// none for weekly snapshots (25w14a) and april fools versions
const major = (id: string): string | undefined => /^(1\.\d+|\d\d)\b/.exec(id)?.[1]
let versionsCache: Promise<McVersion[]> | undefined
let fabricCache: Promise<Set<string>> | undefined

export function NewInstanceDialog({
  open,
  onOpenChange,
  onCreated
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (id: string, loader: LoaderType) => void
}): React.JSX.Element {
  const [versions, setVersions] = useState<McVersion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState('')
  const [snapshots, setSnapshots] = useState(false)
  const [version, setVersion] = useState('')
  const [customName, setCustomName] = useState<string | null>(null)
  const [loader, setLoader] = useState<LoaderType>('vanilla')
  // the major version whose versions are listed, else the majors are
  const [drilled, setDrilled] = useState<string | null>(null)
  const [fabricVersions, setFabricVersions] = useState<Set<string> | null>(null)

  useEffect(() => {
    if (loader !== 'fabric' || fabricVersions) return
    fabricCache ??= window.api.fabricVersions().then((v) => new Set(v)).catch((e) => {
      fabricCache = undefined
      throw e
    })
    fabricCache.then(setFabricVersions, (e) => setError(String(e)))
  }, [loader, fabricVersions])

  useEffect(() => {
    if (!open) return
    let active = true
    setFilter('')
    setSnapshots(false)
    setCustomName(null)
    setLoader('vanilla')
    setDrilled(null)
    setError(null)
    versionsCache ??= window.api.versions().catch((e) => {
      versionsCache = undefined
      throw e
    })
    versionsCache.then(
      (list) => {
        if (!active) return
        setVersions(list)
        setVersion(list.find((v) => v.type === 'release')?.id ?? '')
      },
      (e) => {
        if (active) setError(String(e))
      }
    )
    return () => { active = false }
  }, [open])

  const query = filter.trim().toLowerCase()
  const shown = (versions ?? []).filter(
    (v) =>
      (v.type === 'release' || (snapshots && v.type === 'snapshot')) &&
      v.id.toLowerCase().includes(query) &&
      (loader === 'vanilla' || !!fabricVersions?.has(v.id))
  )
  // the list is newest first: a version with no major joins the group of the release it led up to
  let last = ''
  const groups = Map.groupBy(shown, (v) => (last = major(v.id) ?? last))
  // searching, snapshots or fabric can empty the drilled major: show the majors again
  const drill = drilled ? groups.get(drilled) : undefined
  const selectedMajor = [...groups].find(([, list]) => list.some((v) => v.id === version))?.[0]

  // switching to fabric can hide the selected version: fall back to the newest supported one
  useEffect(() => {
    if (loader === 'fabric' && fabricVersions && versions && !fabricVersions.has(version)) {
      setVersion(versions.find((v) => v.type === 'release' && fabricVersions.has(v.id))?.id ?? '')
    }
  }, [loader, fabricVersions, versions, version])
  const name = customName ?? version
  const canCreate = !saving && !!name.trim() && shown.some((v) => v.id === version)

  const create = async (): Promise<void> => {
    if (!canCreate) return
    setSaving(true)
    setError(null)
    try {
      const id = await window.api.create({ name: name.trim(), version, loader })
      onCreated(id, loader)
      onOpenChange(false)
    } catch (e) {
      setError(String(e))
    } finally {
      setSaving(false)
    }
  }

  const row = (v: McVersion): React.JSX.Element => (
    <label
      key={v.id}
      className={cn(
        'relative flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 hover:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring',
        v.id === version && 'bg-sidebar-accent text-primary hover:bg-sidebar-accent'
      )}
    >
      <input
        type="radio"
        name="version"
        className="sr-only"
        disabled={saving}
        checked={v.id === version}
        onChange={() => setVersion(v.id)}
      />
      <Check className={cn('size-4', v.id !== version && 'invisible')} />
      <span className="font-medium">{v.id}</span>
      {v.type === 'snapshot' && <span className="text-xs text-muted-foreground">Snapshot</span>}
      <span title={new Date(v.releaseTime).toLocaleString()} className="ml-auto text-xs text-muted-foreground tabular-nums">
        {ago(v.releaseTime)}
      </span>
    </label>
  )

  return (
    <Dialog open={open} onOpenChange={saving ? undefined : onOpenChange}>
      <DialogContent className="flex max-h-[calc(100vh-2rem)] flex-col overflow-y-auto overscroll-none sm:max-w-lg">
        <DialogHeader className="flex-row items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><Box className="size-5" /></div>
          <div>
            <DialogTitle className="text-lg">New instance</DialogTitle>
            <DialogDescription>Choose a name and Minecraft version.</DialogDescription>
          </div>
        </DialogHeader>

        <div className="grid gap-2">
          <Label htmlFor="instance-name">Instance name</Label>
          <Input
            id="instance-name"
            className="h-10"
            autoFocus
            disabled={saving}
            placeholder="My survival world"
            value={name}
            onChange={(e) => setCustomName(e.target.value)}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void create()
            }}
          />
        </div>

        <div className="grid gap-2">
          <Label>Mod loader</Label>
          <div className="grid grid-cols-2 gap-1 rounded-xl border bg-sidebar p-1" role="radiogroup" aria-label="Mod loader">
            {(['vanilla', 'fabric'] as const).map((l) => (
              <button
                key={l}
                role="radio"
                aria-checked={loader === l}
                disabled={saving}
                onClick={() => setLoader(l)}
                className={cn(
                  'rounded-lg bg-transparent px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground',
                  loader === l && 'bg-primary text-primary-foreground hover:text-primary-foreground'
                )}
              >
                {l === 'vanilla' ? 'Vanilla' : 'Fabric'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex min-h-36 flex-col gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="version-search">Minecraft version</Label>
            <Label className="text-xs text-muted-foreground">
              <Checkbox checked={snapshots} disabled={saving} onCheckedChange={(c) => setSnapshots(c === true)} />
              Snapshots
            </Label>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="version-search"
              className="h-9 pl-9"
              placeholder="Search versions"
              disabled={saving}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <div className="flex h-[34vh] min-h-0 max-h-72 overflow-hidden rounded-xl border bg-sidebar">
            {drill ? (
              <>
                <button
                  onClick={() => setDrilled(null)}
                  aria-label="All major versions"
                  className="flex w-24 shrink-0 flex-col items-center justify-center gap-1 border-r text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ChevronLeft className="size-4" />
                  <span className="text-lg font-semibold text-foreground">{drilled}</span>
                </button>
                <div className="min-w-0 flex-1 overflow-y-auto overscroll-none p-1.5" role="radiogroup" aria-label="Minecraft versions">
                  {drill.map(row)}
                </div>
              </>
            ) : (
              <div className="flex-1 overflow-y-auto overscroll-none p-1.5">
                {!versions && !error && <p className="p-3 text-muted-foreground">Loading versions…</p>}
                {versions && loader === 'fabric' && !fabricVersions && !error && (
                  <p className="p-3 text-muted-foreground">Loading Fabric versions…</p>
                )}
                {versions && (loader === 'vanilla' || fabricVersions) && !shown.length && (
                  <p className="p-3 text-muted-foreground">No matching versions.</p>
                )}
                <div className="grid grid-cols-4 gap-1">
                  {[...groups.keys()].map((group) => (
                    <button
                      key={group}
                      onClick={() => setDrilled(group)}
                      className={cn(
                        'rounded-lg px-3 py-2.5 font-medium hover:bg-muted',
                        group === selectedMajor && 'bg-sidebar-accent text-primary hover:bg-sidebar-accent'
                      )}
                    >
                      {group}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {error && <p role="alert" className="text-destructive wrap-anywhere">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!canCreate} onClick={create}>{saving ? 'Creating…' : 'Create instance'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
