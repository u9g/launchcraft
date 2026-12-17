import { useEffect, useState } from 'react'
import type { McVersion } from '../../preload'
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
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

let versionsCache: Promise<McVersion[]> | undefined

// Two-step wizard: pick a version, then name the instance
export function NewInstanceDialog({
  open,
  onOpenChange,
  onCreated
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (id: string) => void
}): React.JSX.Element {
  const [versions, setVersions] = useState<McVersion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState<1 | 2>(1)
  const [filter, setFilter] = useState('')
  const [snapshots, setSnapshots] = useState(false)
  const [version, setVersion] = useState<string | null>(null)
  const [name, setName] = useState('')

  useEffect(() => {
    if (!open) return
    setStep(1)
    setFilter('')
    setError(null)
    versionsCache ??= window.api.versions()
    versionsCache.then(
      (v) => {
        setVersions(v)
        setVersion(v.find((x) => x.type === 'release')?.id ?? null)
      },
      (e) => {
        versionsCache = undefined
        setError(String(e))
      }
    )
  }, [open])

  const shown = (versions ?? []).filter(
    (v) => (v.type === 'release' || (snapshots && v.type === 'snapshot')) && v.id.includes(filter.trim())
  )

  const next = async (): Promise<void> => {
    if (step === 1) {
      if (!version) return
      setName(version)
      setStep(2)
      return
    }
    if (!name.trim() || !version) return
    onCreated(await window.api.create({ name: name.trim(), version }))
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New instance</DialogTitle>
          <DialogDescription>
            {step === 1 ? 'Step 1 of 2: choose a Minecraft version' : 'Step 2 of 2: name your instance'}
          </DialogDescription>
        </DialogHeader>

        {step === 1 ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <Input placeholder="Filter versions" value={filter} onChange={(e) => setFilter(e.target.value)} />
              <Label className="shrink-0">
                <Checkbox checked={snapshots} onCheckedChange={(c) => setSnapshots(c === true)} />
                Snapshots
              </Label>
            </div>
            <ScrollArea className="h-72 rounded-lg border">
              <div className="p-1">
                {error && <p className="p-2 text-sm text-destructive">Could not load versions: {error}</p>}
                {!versions && !error && <p className="p-2 text-sm text-muted-foreground">Loading versions…</p>}
                {shown.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setVersion(v.id)}
                    onDoubleClick={() => {
                      setVersion(v.id)
                      setName(v.id)
                      setStep(2)
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent',
                      v.id === version && 'bg-primary text-primary-foreground hover:bg-primary'
                    )}
                  >
                    <span>{v.id}</span>
                    <span className={cn('text-xs', v.id === version ? 'opacity-70' : 'text-muted-foreground')}>
                      {v.releaseTime.slice(0, 10)}
                    </span>
                  </button>
                ))}
              </div>
            </ScrollArea>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Label htmlFor="instance-name">Name</Label>
            <Input
              id="instance-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => e.key === 'Enter' && next()}
            />
            <p className="text-sm text-muted-foreground">
              Minecraft <span className="font-medium text-foreground">{version}</span>
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="outline" disabled={step === 1} onClick={() => setStep(1)}>
            Back
          </Button>
          <Button disabled={step === 1 ? !version : !name.trim()} onClick={next}>
            {step === 1 ? 'Next' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
