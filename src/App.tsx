/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { LabModule, Language } from './types/simulation';
import { TopNav } from './components/TopNav';
import { Module1Lab } from './components/Module1Lab';
import { Module2Lab } from './components/Module2Lab';
import { Module3Lab } from './components/Module3Lab';

export default function App() {
  const [activeModule, setActiveModule] = useState<LabModule>(1);
  const [lang, setLang] = useState<Language>('bn');
  const [resetSignals, setResetSignals] = useState<Record<LabModule, number>>({
    1: 0,
    2: 0,
    3: 0,
  });

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const handleResetActive = () => {
    setResetSignals((prev) => ({
      ...prev,
      [activeModule]: prev[activeModule] + 1,
    }));
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-sky-50 via-sky-50/70 to-slate-50 text-slate-950">
      <TopNav
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
        onReset={handleResetActive}
      />

      <main className="flex-1 w-full max-w-[1680px] mx-auto px-3 sm:px-4 lg:px-5 py-4">
        {activeModule === 1 && <Module1Lab lang={lang} resetSignal={resetSignals[1]} />}
        {activeModule === 2 && <Module2Lab lang={lang} resetSignal={resetSignals[2]} />}
        {activeModule === 3 && <Module3Lab lang={lang} resetSignal={resetSignals[3]} />}
      </main>
    </div>
  );
}
