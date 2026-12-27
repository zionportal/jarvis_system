"""Run interactively on Jupiter under the existing connector's Windows account."""
import os
import sys
import tkinter as tk
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
from roku_updates import discover, enroll, Hold, PROFILE


def main():
    if os.name != "nt" or os.environ.get("COMPUTERNAME", "").upper() != "JUPITER":
        raise SystemExit("Use Jupiter's Windows account.")
    home = Path(os.environ["LOCALAPPDATA"]) / "AI-Studio"
    if not (home / "bridge.dpapi").is_file() or (home / PROFILE).exists():
        raise SystemExit("Check the installed connector or existing enrollment.")
    sys.path.insert(0, str(Path.home() / "OneDrive/Desktop/DOT/OS"))
    from account_store import protect
    host, fingerprint = discover()
    root = tk.Tk()
    root.title("AI BOX   |   Private Roku updates")
    root.configure(bg="#071627", padx=32, pady=26)
    root.resizable(False, False)
    def label(text, size=11, color="#b8d3e5", bold=False):
        item = tk.Label(root, text=text, justify="left", wraplength=455, bg="#071627", fg=color,
                        font=("Segoe UI", size, "bold" if bold else "normal"))
        item.pack(anchor="w", pady=(0, 12))
        return item
    label("AVA    /    JUPITER", 10, "#80ebfa", True)
    label("Private updates for your 65-inch Hisense", 16, "#f7fcff", True)
    label("Enter the developer password you set on the TV. Windows protects it on this PC. "
          "Only verified AVA updates can install while the TV is idle.")
    label("Roku developer password", 10, "#f7fcff", True)
    entry = tk.Entry(root, show="*", width=42, exportselection=False, font=("Segoe UI", 13),
                     relief="flat", fg="#e6f9ff", insertbackground="#80ebfa", bg="#112d40")
    entry.pack(fill="x", ipady=8, pady=(0, 14))
    note = label("Keep this password out of chat.")
    row = tk.Frame(root, bg="#071627")
    row.pack(fill="x")
    def submit(*_):
        if str(save["state"]) != "normal" or not entry.get():
            return
        save.config(state="disabled")
        password = entry.get()
        entry.delete(0, "end")
        note.config(text="Checking this TV only...")
        root.update_idletasks()
        try:
            enroll(home, protect, host, fingerprint, password)
        except Exception as e:
            if isinstance(e, Hold) and str(e) == "check-installer-login":
                note.config(text="The TV declined the login. Check the developer password.")
            else:
                note.config(text="Could not verify this TV. No update was started.")
            save.config(state="normal")
            return
        finally:
            del password
        entry.config(state="disabled")
        note.config(text="TV verified. Windows saved the login privately.", fg="#80ebfa")
        cancel.config(text="Close")
        root.after(5000, root.destroy)
    cancel = tk.Button(row, text="Cancel", command=root.destroy, relief="flat", font=("Segoe UI", 10),
                       padx=18, pady=6, bg="#18354a", fg="white")
    cancel.pack(side="left")
    save = tk.Button(row, text="Verify and save", command=submit, relief="flat",
                     font=("Segoe UI", 10, "bold"), padx=18, pady=6, bg="#80ebfa", fg="#071627")
    save.pack(side="right")
    root.bind("<Return>", submit)
    root.bind("<Escape>", lambda _: root.destroy())
    entry.focus_set()
    root.mainloop()


if __name__ == "__main__":
    main()
