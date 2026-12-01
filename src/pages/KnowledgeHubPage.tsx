import { BookOpen, Calculator, ArrowRight, ChevronRight, HardHat, Construction, Scale, Drill } from 'lucide-react';
import SectionSubNav from '../components/SectionSubNav';

interface KnowledgeHubPageProps {
  onNavigate: (page: string) => void;
  activeSubTab?: string;
}

export default function KnowledgeHubPage({ onNavigate, activeSubTab }: KnowledgeHubPageProps) {
  return (
    <div className="bg-[#f5f5f5] text-[#202628] min-h-screen pb-16">
      {/* Hero Header */}
      <div className="bg-primary text-white border-b border-primary-700 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <button
              onClick={() => onNavigate('home')}
              className="hover:text-white transition-colors flex items-center gap-1"
            >
              Főoldal
            </button>
            <ChevronRight size={13} />
            <span className="text-gray-200 font-medium">Tudástár</span>
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tight">
                Építőipari Tudástár
              </h1>
              <p className="text-gray-300 text-sm md:text-base max-w-3xl leading-relaxed">
                Gépismeret, kivitelezési útmutatók, fogalomtár, kalkulátorok, munkavédelem és szabványok – minden fontos tudás egy helyen, érthetően és rendszerezve.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                onClick={() => onNavigate('safety')}
                className="px-4 py-2.5 bg-accent hover:bg-accent-hover text-white text-xs font-bold rounded-xl transition-all shadow-md flex items-center gap-2"
              >
                <HardHat size={15} />
                Munkavédelem Megnyitása
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Standardized Secondary Sub-navigation Bar */}
      <SectionSubNav
        ariaLabel="Tudástár navigáció"
        onNavigate={onNavigate}
        items={[
          {
            label: 'Gépek',
            page: 'tool?view=gepek',
            icon: <Drill size={14} className="text-accent" />,
            active: activeSubTab === 'gepek',
          },
          {
            label: 'Kivitelezési útmutatók',
            page: 'category?type=utmutatok',
            icon: <Construction size={14} className="text-accent" />,
            active: activeSubTab === 'utmutatok',
          },
          {
            label: 'Fogalomtár',
            page: 'glossary',
            icon: <BookOpen size={14} className="text-accent" />,
            active: activeSubTab === 'glossary',
          },
          {
            label: 'Kalkulátorok',
            page: 'calculations',
            icon: <Calculator size={14} className="text-accent" />,
            active: activeSubTab === 'calculations',
          },
          {
            label: 'Munkavédelem',
            page: 'safety',
            icon: <HardHat size={14} className="text-accent" />,
            active: activeSubTab === 'safety',
          },
          {
            label: 'Szabályok és szabványok',
            page: 'standards',
            icon: <Scale size={14} className="text-accent" />,
            active: activeSubTab === 'standards',
          },
        ]}
      />

      {/* Main Content Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
        {/* Sections Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Card 1: Munkavédelem */}
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm hover:shadow-md transition-all space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl w-fit">
                <HardHat size={24} />
              </div>
              <h3 className="text-xl font-extrabold text-gray-900">Munkavédelem</h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                Strukturált munkavédelmi oktatási anyagok, egyéni védőeszközök, magasban végzett munka, gépbiztonság és esettanulmányok.
              </p>
            </div>
            <div className="pt-2">
              <button
                onClick={() => onNavigate('safety')}
                className="inline-flex items-center gap-2 text-xs font-extrabold text-primary hover:underline"
              >
                Munkavédelem Böngészése <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Card 2: Szabályok és szabványok */}
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm hover:shadow-md transition-all space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl w-fit">
                <Scale size={24} />
              </div>
              <h3 className="text-xl font-extrabold text-gray-900">Szabályok és szabványok</h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                Építőipari szabványok (MSZ EN), jogszabályi előírások, szakmai összefoglalók és csatolt letölthető dokumentumok.
              </p>
            </div>
            <div className="pt-2">
              <button
                onClick={() => onNavigate('standards')}
                className="inline-flex items-center gap-2 text-xs font-extrabold text-primary hover:underline"
              >
                Szabványtár Megnyitása <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Card 3: Fogalomtár */}
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm hover:shadow-md transition-all space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="p-3 bg-blue-50 border border-blue-200 text-blue-800 rounded-xl w-fit">
                <BookOpen size={24} />
              </div>
              <h3 className="text-xl font-extrabold text-gray-900">Fogalomtár</h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                Építőipari kifejezések, műszaki szakszavak és építkezési zsargon magyarázata ábrákkal és szótárral.
              </p>
            </div>
            <div className="pt-2">
              <button
                onClick={() => onNavigate('glossary')}
                className="inline-flex items-center gap-2 text-xs font-extrabold text-primary hover:underline"
              >
                Fogalomtár Böngészése <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Card 4: Kalkulátorok */}
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm hover:shadow-md transition-all space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="p-3 bg-teal-50 border border-teal-200 text-teal-800 rounded-xl w-fit">
                <Calculator size={24} />
              </div>
              <h3 className="text-xl font-extrabold text-gray-900">Kalkulátorok</h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                Anyagszükséglet számítások, rétegrendi hőszigetelés becslések, betonacél súlyméretezés és kalkulátorok.
              </p>
            </div>
            <div className="pt-2">
              <button
                onClick={() => onNavigate('calculations')}
                className="inline-flex items-center gap-2 text-xs font-extrabold text-primary hover:underline"
              >
                Számítási Modul Megnyitása <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Card 5: Gépek */}
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm hover:shadow-md transition-all space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="p-3 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-xl w-fit">
                <Drill size={24} />
              </div>
              <h3 className="text-xl font-extrabold text-gray-900">Gépek</h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                Építőipari gépek és kisgépek működési elvei, biztonságos használata, karbantartása és szakmai gépismeret.
              </p>
            </div>
            <div className="pt-2">
              <button
                onClick={() => onNavigate('tool?view=gepek')}
                className="inline-flex items-center gap-2 text-xs font-extrabold text-primary hover:underline"
              >
                Gépismeret Megnyitása <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Card 6: Kivitelezési útmutatók */}
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm hover:shadow-md transition-all space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="p-3 bg-orange-50 border border-orange-200 text-orange-700 rounded-xl w-fit">
                <Construction size={24} />
              </div>
              <h3 className="text-xl font-extrabold text-gray-900">Kivitelezési útmutatók</h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                Lépésről lépésre felépített műszaki útmutatók, rétegrendek, anyagigények és ellenőrző listák.
              </p>
            </div>
            <div className="pt-2">
              <button
                onClick={() => onNavigate('category?type=utmutatok')}
                className="inline-flex items-center gap-2 text-xs font-extrabold text-primary hover:underline"
              >
                Útmutatók Böngészése <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
