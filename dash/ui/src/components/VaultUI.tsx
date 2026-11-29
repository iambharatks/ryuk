import { useState } from "react";
import { Check, Copy, Download, KeyRound, Lock, ShieldCheck, Unlock } from "lucide-react";
import { type Plaintext, useVault, vault } from "../vault";

const MIN_PASS = 12;

/** How strong a passphrase is, roughly (length and variety). Enough to steer, not a guarantee. */
function strength(p: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (p.length < MIN_PASS) return { score: 0, label: `at least ${MIN_PASS} characters` };
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length + (/\s/.test(p) ? 1 : 0);
  if (p.length >= 20 && kinds >= 2) return { score: 3, label: "strong" };
  if (p.length >= 16 || kinds >= 3) return { score: 2, label: "good" };
  return { score: 1, label: "okay — longer is better" };
}

/**
 * Shown where money or health data would appear: set the vault up, or unlock it.
 * `what` names what's behind it ("your money", "Apple Health numbers").
 */
export function VaultGate({ what, onOpen }: { what: string; onOpen?: () => void }) {
  const v = useVault();
  if (v.status === "loading") return <div className="card h-40 animate-pulse" />;
  if (v.status === "error") return <div className="card p-6 text-[14px] text-apple">{v.error}</div>;
  if (v.status === "none") return <VaultSetup onDone={onOpen} />;
  return <VaultUnlock what={what} onOpen={onOpen} />;
}

export function VaultUnlock({ what, onOpen }: { what: string; onOpen?: () => void }) {
  const [pass, setPass] = useState("");
  const [recovery, setRecovery] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      if (recovery != null) await vault.unlockWithRecovery(recovery, remember); else await vault.unlock(pass, remember);
      onOpen?.();
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  };
  return (
    <form onSubmit={go} className="card mx-auto max-w-md p-6 text-center">
      <Lock size={22} className="mx-auto text-apple" />
      <h3 className="mt-3 font-serif text-[24px] text-ink">The vault is locked</h3>
      <p className="mt-1 text-[13.5px] text-slate">{what[0].toUpperCase() + what.slice(1)} {what.endsWith("s") ? "are" : "is"} encrypted with your key. Unlock to read {what.endsWith("s") ? "them" : "it"} here; nothing leaves this device unencrypted.</p>
      {recovery == null ? (
        <input type="password" autoFocus autoComplete="current-password" className="field mt-5 text-center" placeholder="Vault passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
      ) : (
        <input autoFocus autoComplete="off" spellCheck={false} className="field mt-5 text-center font-mono uppercase" placeholder="XXXX-XXXX-… recovery key" value={recovery} onChange={(e) => setRecovery(e.target.value)} />
      )}
      <label className="mt-3 flex items-center justify-center gap-2 text-[12.5px] text-slate">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-[#C84B31]" />
        Keep unlocked on this device for 12 hours
      </label>
      {err && <p className="mt-3 text-[13px] text-apple">{err}</p>}
      <button disabled={busy || (recovery == null ? !pass : !recovery)} className="btn mt-4 w-full justify-center !border-apple/50 min-h-[44px]"><Unlock size={14} />{busy ? "Unlocking… (a second)" : "Unlock"}</button>
      <button type="button" onClick={() => { setRecovery(recovery == null ? "" : null); setErr(""); }} className="mt-3 text-[12.5px] text-slate underline-offset-2 hover:text-ink hover:underline">
        {recovery == null ? "Forgot the passphrase? Use the recovery key" : "Use the passphrase instead"}
      </button>
    </form>
  );
}

/** First time: choose a passphrase, keep the recovery key, seal everything that's already stored. */
export function VaultSetup({ onDone }: { onDone?: () => void }) {
  const v = useVault();
  const [step, setStep] = useState<"intro" | "pass" | "recovery" | "sealing" | "done">("intro");
  const [pass, setPass] = useState(""), [pass2, setPass2] = useState("");
  const [recovery, setRecovery] = useState("");
  const [saved, setSaved] = useState(false), [confirm, setConfirm] = useState("");
  const [left, setLeft] = useState<Plaintext | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const st = strength(pass);
  const lastGroup = recovery.split("-").at(-1) ?? "";

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (st.score === 0) return setErr(`Use at least ${MIN_PASS} characters.`);
    if (pass !== pass2) return setErr("The two passphrases don't match.");
    setBusy(true); setErr("");
    try { setRecovery(await vault.create(pass)); setPass(""); setPass2(""); setStep("recovery"); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };
  const seal = async () => {
    setStep("sealing"); setErr("");
    try { await vault.sealOlderRows(setLeft); setStep("done"); onDone?.(); }
    catch (x) { setErr((x as Error).message); setStep("recovery"); }
  };
  const save = () => {
    const blob = new Blob([`Ryuk vault recovery key\n\n${recovery}\n\nKeep this offline or in your password manager. With it, anyone can unlock your vault; without it and your passphrase, nobody can — not even you.\n`], { type: "text/plain" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "ryuk-recovery-key.txt" });
    document.body.appendChild(a); a.click(); a.remove();
  };
  const plain = v.status === "none" || v.status === "unlocked" ? v.plaintext : null;
  const older = plain ? plain.finance + plain.attempts + plain.health : 0;

  return (
    <div className="card mx-auto max-w-lg p-6">
      <div className="flex items-center gap-2.5"><ShieldCheck size={20} className="text-apple" /><h3 className="font-serif text-[24px] text-ink">Encrypt your money &amp; health data</h3></div>

      {step === "intro" && (<>
        <ul className="mt-4 space-y-2 text-[13.5px] text-slate">
          <li>• Amounts, merchants, account digits, balances, notes and every Apple Health value are encrypted before they're stored.</li>
          <li>• The server keeps only a <b className="text-ink">public</b> key: it can lock new data, never open it. Only your passphrase (or recovery key) opens it, in your browser.</li>
          <li>• Dates, categories and workouts stay readable, so filing, Telegram /today and the nightly summary keep working.</li>
          <li>• <b className="text-apple">If you lose both the passphrase and the recovery key, the encrypted data can never be read again.</b></li>
        </ul>
        <button onClick={() => setStep("pass")} className="btn mt-5 w-full justify-center !border-apple/50 min-h-[44px]"><KeyRound size={14} />Choose a passphrase</button>
      </>)}

      {step === "pass" && (
        <form onSubmit={create} className="mt-4 space-y-2">
          <input type="password" autoFocus autoComplete="new-password" className="field" placeholder={`Vault passphrase (${MIN_PASS}+ characters, a short sentence works)`} value={pass} onChange={(e) => setPass(e.target.value)} />
          <div className="flex items-center gap-2">
            <div className="flex flex-1 gap-1">{[1, 2, 3].map((i) => <span key={i} className={`h-1 flex-1 rounded-full ${st.score >= i ? (st.score === 1 ? "bg-[#d9a441]" : "bg-[#8fbf9a]") : "bg-hairline"}`} />)}</div>
            <span className="font-mono text-[10.5px] text-slate-dim">{pass ? st.label : ""}</span>
          </div>
          <input type="password" autoComplete="new-password" className="field" placeholder="Same passphrase again" value={pass2} onChange={(e) => setPass2(e.target.value)} />
          <p className="text-[12px] text-slate-dim">Use something you don't use anywhere else. It never leaves this browser; it's stretched 600,000 times (PBKDF2-SHA256) before use.</p>
          {err && <p className="text-[13px] text-apple">{err}</p>}
          <button disabled={busy} className="btn w-full justify-center !border-apple/50 min-h-[44px]">{busy ? "Making your key… (a second)" : "Create the vault"}</button>
        </form>
      )}

      {step === "recovery" && (<>
        <p className="mt-4 text-[13.5px] text-slate">This is your <b className="text-ink">recovery key</b>. It's shown once. With it you can reset the passphrase; without it and the passphrase, the data is gone.</p>
        <div className="mt-3 rounded-xl border border-apple/40 bg-apple/[0.06] p-4 text-center font-mono text-[15px] leading-relaxed tracking-wide text-ink break-all select-all">{recovery}</div>
        <div className="mt-2 flex gap-2">
          <button type="button" className="btn flex-1 justify-center" onClick={() => navigator.clipboard?.writeText(recovery)}><Copy size={14} />Copy</button>
          <button type="button" className="btn flex-1 justify-center" onClick={save}><Download size={14} />Save as file</button>
        </div>
        <label className="mt-4 flex items-start gap-2.5 text-[13px] text-slate">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 accent-[#C84B31]" />
          I've stored it somewhere safe (a password manager or on paper), not in this project folder.
        </label>
        <input className="field mt-3 text-center font-mono uppercase" placeholder={`Type its last group to confirm`} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {err && <p className="mt-2 text-[13px] text-apple">{err}</p>}
        <button disabled={!saved || confirm.trim().toUpperCase() !== lastGroup} onClick={seal} className="btn mt-3 w-full justify-center !border-apple/50 min-h-[44px] disabled:opacity-40">
          <Check size={14} />{older ? `Done — now encrypt ${older} older row${older === 1 ? "" : "s"}` : "Done"}
        </button>
      </>)}

      {step === "sealing" && (
        <p className="mt-5 text-center text-[14px] text-slate">Encrypting what's already stored…{left ? ` ${left.finance + left.attempts + left.health} left` : ""}</p>
      )}
      {step === "done" && (
        <p className="mt-5 text-center text-[14px] text-ink">🔒 Done. Everything is encrypted, and this device is unlocked.</p>
      )}
    </div>
  );
}

/** For the Keys panel: lock now, change the passphrase, finish sealing older rows. */
export function VaultSettings() {
  const v = useVault();
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(""), [useRec, setUseRec] = useState(false), [next, setNext] = useState("");
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  if (v.status === "loading" || v.status === "error") return null;
  const older = "plaintext" in v ? v.plaintext.finance + v.plaintext.attempts + v.plaintext.health : 0;
  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    if (strength(next).score === 0) return setMsg(`The new passphrase needs ${MIN_PASS}+ characters.`);
    setBusy(true); setMsg("");
    try { await vault.changePassphrase(useRec ? { recovery: cur } : { passphrase: cur }, next); setMsg("Passphrase changed."); setCur(""); setNext(""); setOpen(false); }
    catch (x) { setMsg((x as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="rounded-xl border border-hairline p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[13.5px] text-ink">
          {v.status === "unlocked" ? <Unlock size={14} className="text-[#8fbf9a]" /> : <Lock size={14} className={v.status === "none" ? "text-slate" : "text-apple"} />}
          {v.status === "none" ? "Not set up: money & health are stored readable" : v.status === "locked" ? "Locked" : "Unlocked on this device"}
        </span>
        {v.status === "unlocked" && <button className="btn !py-1 !px-2.5 text-[12px]" onClick={() => vault.lock()}><Lock size={12} />Lock</button>}
      </div>
      {v.status === "unlocked" && older > 0 && (
        <button className="btn mt-2 w-full justify-center text-[12.5px]" disabled={busy} onClick={async () => { setBusy(true); try { await vault.sealOlderRows(); setMsg("All older rows encrypted."); } catch (x) { setMsg((x as Error).message); } finally { setBusy(false); } }}>
          Encrypt {older} older row{older === 1 ? "" : "s"}
        </button>
      )}
      {v.status !== "none" && (open ? (
        <form onSubmit={change} className="mt-2 space-y-2">
          <input type="password" className="field" placeholder={useRec ? "Recovery key" : "Current passphrase"} value={cur} onChange={(e) => setCur(e.target.value)} />
          <input type="password" autoComplete="new-password" className="field" placeholder={`New passphrase (${MIN_PASS}+ characters)`} value={next} onChange={(e) => setNext(e.target.value)} />
          <div className="flex items-center justify-between">
            <button type="button" className="text-[12px] text-slate hover:text-ink" onClick={() => setUseRec(!useRec)}>{useRec ? "Use the current passphrase" : "Forgot it? Use the recovery key"}</button>
            <button disabled={busy || !cur || !next} className="btn !py-1 text-[12.5px]">Change</button>
          </div>
        </form>
      ) : <button className="mt-2 text-[12.5px] text-slate hover:text-ink" onClick={() => setOpen(true)}>Change the vault passphrase…</button>)}
      {msg && <p className="mt-2 text-[12.5px] text-slate">{msg}</p>}
    </div>
  );
}
