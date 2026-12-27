import { generateRecoveryCode } from "@/lib/encrypted-backup";

// The code exists only in this dialog and the encryption call. Never log,
// transmit, or persist it in localStorage.
export function askRecoveryCode(mode: "create" | "restore", method: "email" | "file" = "email"): Promise<string> {
  return new Promise((resolve, reject) => {
    if (document.querySelector("dialog[open]")) return reject(new Error("Another dialog is open."));
    const dialog = document.createElement("dialog");
    dialog.className = "approval-sheet";
    dialog.setAttribute("aria-label", mode === "create" ? "Save your recovery code" : "Restore wallet");
    const code = mode === "create" ? generateRecoveryCode() : "";
    dialog.innerHTML = mode === "create" ?
      '<h2>Save your recovery code</h2><p>Store this code offline or in your password manager. You need it and your ' + (method === "file" ? "encrypted backup file" : "email") + ' to restore your wallet. Anyone with the code and backup can open it.</p><p class="mono recovery-code" style="overflow-wrap:anywhere;user-select:all"></p><label><input type="checkbox" class="saved-code"> I saved my recovery code</label>' :
      '<h2>Enter recovery code</h2><p>Use the code you saved when backing up your wallet.</p><label>Recovery code<input class="input" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="48"></label>';
    const actions = document.createElement("div"); actions.className = "row";
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className="btn-ghost"; cancel.textContent="Cancel";
    const confirm = document.createElement("button"); confirm.type="button"; confirm.className="btn"; confirm.textContent=mode==="create"?"Save backup":"Restore wallet"; confirm.disabled=true;
    actions.append(cancel,confirm); dialog.append(actions);
    if(mode==="create") {
      dialog.querySelector(".recovery-code")!.textContent=code;
      const check=dialog.querySelector<HTMLInputElement>(".saved-code")!;
      check.addEventListener("change",()=>{confirm.disabled=!check.checked;});
    } else {
      const input=dialog.querySelector<HTMLInputElement>(".input")!;
      input.addEventListener("input",()=>{confirm.disabled=!/^[a-f0-9]{32}$/i.test(input.value.replace(/[\s-]/g,""));});
    }
    const close=()=>{dialog.close();dialog.remove();};
    const abort=()=>{close();reject(new Error("Recovery cancelled. No backup was changed."));};
    cancel.onclick=abort; dialog.addEventListener("cancel",e=>{e.preventDefault();abort();});
    confirm.onclick=()=>{const value=mode==="create"?code:dialog.querySelector<HTMLInputElement>(".input")!.value;close();resolve(value);};
    document.body.append(dialog);dialog.showModal();
  });
}
