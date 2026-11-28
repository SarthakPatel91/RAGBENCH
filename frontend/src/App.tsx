import { useEffect, useState } from 'react';
import { Layout, type NavTab } from './components/Layout';
import { api } from './api';
import { ConfigPage } from './pages/ConfigPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { HistoryPage } from './pages/HistoryPage';
import { ResultsPage } from './pages/ResultsPage';
import { RunPage } from './pages/RunPage';
import type { RunSummary } from './types';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('config');
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [activeRun, setActiveRun] = useState<RunSummary | null>(null);

  useEffect(() => {
    api
      .listRuns()
      .then((runs) => {
        const inProgress = runs.find((r) => r.status === 'running' || r.status === 'pending');
        if (inProgress) {
          setActiveRun(inProgress);
        }
      })
      .catch(() => {
        // Ignore initial background check errors
      });
  }, []);

  useEffect(() => {
    if (!activeRun || (activeRun.status !== 'pending' && activeRun.status !== 'running')) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const updated = await api.getRun(activeRun.id);
        setActiveRun(updated);
      } catch {
        // Keep polling on transient error
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeRun]);

  const handleOpenResults = (runId: number) => {
    setSelectedRunId(runId);
    setActiveTab('results');
  };

  const isRunActive = activeRun?.status === 'pending' || activeRun?.status === 'running';

  return (
    <Layout activeTab={activeTab} onTabChange={setActiveTab} isRunActive={isRunActive}>
      {activeTab === 'config' && <ConfigPage />}
      {activeTab === 'datasets' && <DatasetsPage />}
      {activeTab === 'run' && (
        <RunPage
          activeRun={activeRun}
          onRunStarted={setActiveRun}
          onOpenResults={handleOpenResults}
        />
      )}
      {activeTab === 'results' && (
        <ResultsPage selectedRunId={selectedRunId} onSelectRun={setSelectedRunId} />
      )}
      {activeTab === 'history' && <HistoryPage onOpenResults={handleOpenResults} />}
    </Layout>
  );
}

export default App;
