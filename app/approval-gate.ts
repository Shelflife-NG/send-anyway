// PIN approval sheet for the Anyway browser wallet when no passkey is set.
// Passkey wallets approve with biometrics/device PIN through WebAuthn
// instead. This sheet only collects the PIN; verification (PBKDF2, lockout)
// lives in lib/browser-wallet.ts. Nothing is signed if the sheet is closed.
export function askWalletPin(options: {
  title: string;
  detail: string;
  mode: "set" | "enter";
}): Promise<string> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(".approval-scrim")) { reject(new Error("Another approval is already open.")); return; }
    const previous = document.activeElement as HTMLElement | null;
    const scrim = document.createElement("div");
    scrim.className = "approval-scrim";
    scrim.innerHTML = `
      <section class="approval-sheet" role="dialog" aria-modal="true" aria-label="${options.title}">
        <h2></h2>
        <p class="approval-detail"></p>
        <label for="approval-wallet-pin">${options.mode === "set" ? "Create a 6-digit PIN" : "Enter your 6-digit PIN"}</label>
        <input id="approval-wallet-pin" aria-describedby="approval-pin-error" class="input approval-pin" type="password" inputmode="numeric" autocomplete="off"
          maxlength="6" pattern="[0-9]*" placeholder="••••••" aria-label="Wallet PIN" />
        ${options.mode === "set" ? `<label for="approval-wallet-pin-again">Type it again</label>
        <input id="approval-wallet-pin-again" aria-describedby="approval-pin-error" class="input approval-pin-again" type="password" inputmode="numeric" autocomplete="off"
          maxlength="6" pattern="[0-9]*" placeholder="••••••" aria-label="Wallet PIN again" />` : ""}
        <p id="approval-pin-error" class="approval-error" role="alert"></p>
        <div class="row">
          <button type="button" class="btn-ghost approval-cancel">Cancel</button>
          <button type="button" class="btn approval-ok">${options.mode === "set" ? "Set PIN and approve" : "Approve"}</button>
        </div>
        <small>This PIN protects approvals on this device. Anyway never sees it. Forget it and this device wallet cannot approve until you import your backup key.</small>
      </section>`;
    scrim.querySelector("h2")!.textContent = options.title;
    scrim.querySelector(".approval-detail")!.textContent = options.detail;
    document.body.appendChild(scrim);
    const pin = scrim.querySelector<HTMLInputElement>(".approval-pin")!;
    const again = scrim.querySelector<HTMLInputElement>(".approval-pin-again");
    const error = scrim.querySelector<HTMLElement>(".approval-error")!;
    const cancel = () => { close(); reject(new Error("Approval cancelled. Nothing was sent.")); };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); cancel(); return; }
      if (event.key !== "Tab") return;
      const controls = [...scrim.querySelectorAll<HTMLElement>("input, button")];
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0].focus(); }
    };
    const close = () => { scrim.remove(); document.removeEventListener("keydown", key); if (previous?.isConnected) previous.focus(); };
    document.addEventListener("keydown", key);
    const fail = (message: string, input: HTMLInputElement = pin) => { error.textContent = message; input.setAttribute("aria-invalid","true"); input.focus(); };
    for (const input of [pin, again]) {
      input?.addEventListener("input", () => { input.value = input.value.replace(/\D/g, "").slice(0, 6); error.textContent = ""; pin.removeAttribute("aria-invalid"); again?.removeAttribute("aria-invalid"); });
      input?.addEventListener("keydown", (event) => { if (event.key === "Enter") submit(); });
    }
    const submit = () => {
      if (!/^\d{6}$/.test(pin.value)) return fail("Use exactly 6 numbers.");
      if (/^(\d)\1{5}$|^012345$|^123456$|^654321$/.test(pin.value)) return fail("That PIN is too easy to guess. Pick another.");
      if (again && again.value !== pin.value) return fail("PINs do not match.", again);
      const value = pin.value;
      close();
      resolve(value);
    };
    scrim.querySelector(".approval-ok")!.addEventListener("click", submit);
    scrim.querySelector(".approval-cancel")!.addEventListener("click", () => {
      cancel();
    });
    scrim.addEventListener("click", (event) => {
      if (event.target === scrim) cancel();
    });
    setTimeout(() => pin.focus(), 50);
  });
}
