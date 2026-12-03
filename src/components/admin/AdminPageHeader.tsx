import type { ReactNode } from 'react';

interface AdminPageHeaderProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  cardBorder: string;
  cardHighlight: string;
  textColor: string;
  mutedTextColor?: string;
}

/**
 * Shared glassmorphic page header for Admin views.
 * Consumes SiteSettings colors and saved visualEffects CSS variables without introducing new palettes.
 */
export default function AdminPageHeader({
  title,
  description,
  icon,
  badge,
  actions,
  cardBorder,
  cardHighlight,
  textColor,
  mutedTextColor = '#94A3B8',
}: AdminPageHeaderProps) {
  return (
    <section
      style={{ borderColor: cardBorder, color: textColor }}
      className="et-admin-glass-hero et-dashboard-enter relative overflow-hidden border rounded-2xl p-5 sm:p-6"
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[2px]"
        style={{
          background: `linear-gradient(90deg, ${cardHighlight}, ${cardHighlight}50 45%, transparent 90%)`,
        }}
      />

      <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          {icon && (
            <span
              style={{
                backgroundColor: `${cardHighlight}1F`,
                borderColor: `${cardHighlight}40`,
                color: textColor === '#000000' ? '#111827' : cardHighlight,
              }}
              className="p-2.5 rounded-xl border shrink-0 mt-0.5"
            >
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight" style={{ color: textColor }}>
                {title}
              </h1>
              {badge}
            </div>
            {description && (
              <p className="text-xs sm:text-sm mt-1 leading-relaxed" style={{ color: mutedTextColor }}>
                {description}
              </p>
            )}
          </div>
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center shrink-0">
            {actions}
          </div>
        )}
      </div>
    </section>
  );
}
