import React from 'react';
import {
  Activity,
  BarChart3,
  Database,
  History,
  Play,
  Settings2,
} from 'lucide-react';

export type NavTab = 'config' | 'datasets' | 'run' | 'results' | 'history';

interface LayoutProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  isRunActive?: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'config', label: 'Connection', icon: Settings2 },
  { id: 'datasets', label: 'Datasets', icon: Database },
  { id: 'run', label: 'Evaluate', icon: Play },
  { id: 'results', label: 'Results', icon: BarChart3 },
  { id: 'history', label: 'History', icon: History },
];

export function Layout({ activeTab, onTabChange, isRunActive = false, children }: LayoutProps) {
  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-100 flex flex-col">
      <header className="border-b border-slate-800/80 bg-[#0f172a]/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
              <Activity className="w-4 h-4 text-sky-400" />
            </div>
            <div>
              <span className="font-semibold tracking-tight text-slate-100">RAGBENCH</span>
              <span className="ml-2 text-xs text-slate-400 hidden sm:inline">
                RAGAS + Gemini Evaluation
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-1 overflow-x-auto">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => onTabChange(id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                  {id === 'run' && isRunActive && (
                    <span
                      className="h-2 w-2 rounded-full bg-sky-400 animate-pulse"
                      title="Evaluation running"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {children}
      </main>
    </div>
  );
}
