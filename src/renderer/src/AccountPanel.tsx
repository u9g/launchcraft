import { useEffect, useState } from 'react'
import { LogIn, LogOut, Pencil } from 'lucide-react'
import type { Account, Events } from '../../preload'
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

const errorMessage = (e: unknown): string => String(e).replace(/^Error: Error invoking remote method '\w+': (Error: )?/, '')

export function AccountPanel({
  account,
  onAccountChange
}: {
  account: Account | null
  onAccountChange: (account: Account | null) => void
}): React.JSX.Element {
  const [code, setCode] = useState<Events['loginCode']>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // the name typed in the rename dialog, null while it is closed
  const [draft, setDraft] = useState<string | null>(null)

  // the code can also arrive during a launch, when cached tokens can no longer be refreshed
  useEffect(() => window.api.on('loginCode', setCode), [])
  useEffect(() => {
    window.api.account().then(onAccountChange)
  }, [onAccountChange])

  const signIn = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      onAccountChange(await window.api.login())
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const rename = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      onAccountChange(await window.api.renameAccount(draft!.trim()))
      setDraft(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t p-3">
      {account ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col">
            <span className="text-xs text-muted-foreground">Signed in as</span>
            <span className="truncate text-sm font-medium">{account.name}</span>
          </div>
          <div className="flex">
            <Button size="icon" variant="ghost" title="Change name" onClick={() => setDraft(account.name)}>
              <Pencil />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              title="Sign out"
              onClick={async () => {
                await window.api.logout()
                onAccountChange(null)
              }}
            >
              <LogOut />
            </Button>
          </div>
        </div>
      ) : (
        <Button disabled={busy} onClick={signIn}>
          <LogIn /> {busy ? 'Signing in…' : 'Sign in with Microsoft'}
        </Button>
      )}
      {error && draft === null && <p className="text-xs text-destructive">{error}</p>}

      <Dialog
        open={draft !== null}
        onOpenChange={(open) => {
          if (open) return
          setDraft(null)
          setError(null)
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Change Minecraft name</DialogTitle>
            <DialogDescription>Minecraft allows one name change every 30 days.</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void rename()
            }}
          >
            <Input autoFocus aria-label="New name" value={draft ?? ''} onChange={(e) => setDraft(e.target.value)} />
            {error && <p className="text-xs text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="submit" disabled={busy || !draft?.trim() || draft.trim() === account?.name}>
                {busy ? 'Changing…' : 'Change name'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!code} onOpenChange={(open) => !open && setCode(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Sign in with Microsoft</DialogTitle>
            <DialogDescription>
              Enter this code at <span className="text-foreground">{code?.url}</span>, then come back here.
            </DialogDescription>
          </DialogHeader>
          <p className="rounded-lg border bg-muted/40 py-4 text-center font-mono text-3xl tracking-widest select-all">
            {code?.code}
          </p>
          <DialogFooter>
            <Button
              className="w-full"
              onClick={() => {
                navigator.clipboard.writeText(code!.code)
                window.api.openLoginPage()
              }}
            >
              Copy code and open browser
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
