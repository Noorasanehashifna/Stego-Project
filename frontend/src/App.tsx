import { useState } from "react";
import { Lock, Microscope, Shield, Unlock } from "lucide-react";
import { AnalyzerTab } from "./components/AnalyzerTab";
import { DecodeTab } from "./components/DecodeTab";
import { EncodeTab } from "./components/EncodeTab";

type TabId = "analyze" | "encode" | "decode";

const TABS: { id: TabId; label: string; icon: typeof Microscope }[] = [
  { id: "analyze", label: "Forensic Analyzer", icon: Microscope },
  { id: "encode", label: "Hide Secret", icon: Lock },
  { id: "decode", label: "Extract Secret", icon: Unlock },
];

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>("analyze");

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-50">
                StegoLab
              </h1>
              <p className="text-xs text-slate-400">
                LSB Steganography &amp; Image Forensics Studio
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs text-slate-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            API: <span className="font-mono text-slate-200">http://localhost:8000</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <nav
          aria-label="Steganography tools"
          className="mb-6 inline-flex w-full flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 p-1.5 sm:w-auto"
        >
          {TABS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition sm:flex-initial ${
                  isActive
                    ? "bg-cyan-500 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-slate-100"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </nav>

        {activeTab === "analyze" && <AnalyzerTab />}
        {activeTab === "encode" && <EncodeTab />}
        {activeTab === "decode" && <DecodeTab />}
      </main>
    </div>
  );
}

export default App;
