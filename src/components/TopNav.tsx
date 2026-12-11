import React from 'react';
import { RotateCcw, Languages } from 'lucide-react';
import { LabModule, Language } from '../types/simulation';
import { getT } from '../i18n/translations';

interface TopNavProps {
  activeModule: LabModule;
  onSelectModule: (m: LabModule) => void;
  lang: Language;
  onToggleLang: () => void;
  onReset: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeModule,
  onSelectModule,
  lang,
  onToggleLang,
  onReset,
}) => {
  const t = getT(lang);

  const tabs: { id: LabModule; label: string }[] = [
    { id: 1, label: t.tab1Short },
    { id: 2, label: t.tab2Short },
    { id: 3, label: t.tab3Short },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-sky-200 shadow-xs">
      <div className="max-w-[1680px] mx-auto px-4 lg:px-5 py-2.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-3">
        {/* Left: Dynamic Studio Title */}
        <div className="flex items-center gap-2.5 min-w-0 shrink">
          <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center font-mono-num font-bold text-sm shrink-0 shadow-xs">
            Δv
          </div>
          <h1 className="text-[15px] sm:text-base font-extrabold tracking-tight text-slate-950 truncate">
            {t.studioTitle}
          </h1>
        </div>

        {/* Center: 3 Interactive Lab Mode Tabs (Pill Navigation) */}
        <nav
          aria-label="Laboratory modules"
          className="order-3 xl:order-2 w-full xl:w-auto flex items-center gap-1 p-1 bg-sky-100/80 border border-sky-200 rounded-full overflow-x-auto"
        >
          {tabs.map((tab) => {
            const active = activeModule === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectModule(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-bold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-700 hover:text-slate-950 hover:bg-white/70'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Language Switcher, Reset Button, Bold Red Institution Badge */}
        <div className="order-2 xl:order-3 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-slate-900 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Switch Language"
          >
            <Languages className="w-3.5 h-3.5 text-sky-700" />
            <span>{t.langSwitch}</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-sky-200 text-slate-800 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
            <span>{t.reset}</span>
          </button>

          <span className="bg-rose-50 border border-rose-300 text-rose-600 font-extrabold px-3 py-1 rounded-full text-sm whitespace-nowrap shrink-0">
            উদ্ভাস
          </span>
        </div>
      </div>
    </header>
  );
};
