import React from 'react';

/** The branded two-column shell shared by the sign-in, forgot-password and set-password screens. */
export const AuthLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen flex flex-col lg:flex-row bg-[#F5F7FA] text-[#0F233A]">
    {/* Left Brand Panel (Logo Deep Navy + Gold/Cyan Fiber Geometry) */}
    <div className="relative lg:w-[46%] xl:w-[44%] bg-[#0E2E52] text-white px-6 py-10 sm:px-12 lg:py-14 flex flex-col justify-between overflow-hidden">
      <svg
        aria-hidden="true"
        viewBox="0 0 600 700"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
        preserveAspectRatio="xMidYMid slice"
      >
        <path d="M-40 520 C 140 430, 260 290, 560 120" fill="none" stroke="#24B8CE" strokeWidth="2.5" />
        <path d="M-20 575 C 170 480, 310 350, 610 195" fill="none" stroke="#D19A1B" strokeWidth="2.5" />
        <circle cx="430" cy="195" r="7" fill="#24B8CE" />
        <circle cx="365" cy="340" r="7" fill="#D19A1B" />
      </svg>

      <div className="relative z-10 space-y-10">
        <div className="inline-flex items-center rounded-xl bg-white px-4 py-2.5 shadow-sm">
          <img
            src="/assets/aistudio/image_7b5bb30e.png"
            alt="Goldlink Fiber Solutions"
            referrerPolicy="no-referrer"
            className="h-12 w-auto object-contain"
          />
        </div>

        <div className="max-w-lg space-y-4">
          <p className="text-xs font-medium tracking-wide text-[#7CD6E6]">
            Gold Link Networks · Enterprise Resource Planning
          </p>
          <h1 className="text-3xl sm:text-4xl font-display font-bold leading-tight text-white text-balance">
            Centralised ERP for Equipment Sales &amp; Operations
          </h1>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
            Manage Point of Sale, Safaricom M-Pesa billing, fiber inventory control, workforce attendance, CRM leads,
            and customer campaigns from one workspace.
          </p>
        </div>
      </div>

      <div className="relative z-10 mt-10 pt-8 border-t border-white/15 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="font-semibold text-[#F5C756]">POS &amp; M-Pesa</div>
            <div className="text-slate-300 mt-0.5">Daraja STK &amp; instant stock deduction</div>
          </div>
          <div>
            <div className="font-semibold text-[#7CD6E6]">Tax Invoicing</div>
            <div className="text-slate-300 mt-0.5">16% VAT PDFs &amp; collections</div>
          </div>
          <div>
            <div className="font-semibold text-white">7 Staff Roles</div>
            <div className="text-slate-300 mt-0.5">Role-scoped module permissions</div>
          </div>
        </div>
        <div className="text-xs text-slate-400 pt-2">Gold Link Networks · Prepared by Signal Sphere LTD</div>
      </div>
    </div>

    {/* Right panel */}
    <main className="flex-1 flex items-center justify-center px-4 py-10 sm:px-8">
      <div className="w-full max-w-md space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">{children}</div>
      </div>
    </main>
  </div>
);

export const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white py-2.5 text-sm text-[#0F233A] placeholder:text-slate-400 focus:border-[#124273] focus:outline-none focus:ring-2 focus:ring-[#124273]/20';

export const primaryButtonClass =
  'w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#124273] hover:bg-[#0B2B4C] disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124273] focus-visible:ring-offset-2';
