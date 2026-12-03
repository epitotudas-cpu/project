import type { ReactNode } from 'react';

interface AdminEmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  cardBorder: string;
  cardHighlight: string;
  textColor: string;
  mutedTextColor?: string;
}

/**
 * Shared empty state panel for Admin lists and tables.
 */
export default function AdminEmptyState({
  icon,
  title,
  description,
  action,
  cardBorder,
  cardHighlight,
  textColor,
  mutedTextColor = '#94A3B8',
}: AdminEmptyStateProps) {
  return (
    <div
      style={{ borderColor: cardBorder, color: textColor }}
      className="et-admin-glass et-dashboard-enter border rounded-2xl p-10 sm:p-12 text-center flex flex-col items-center justify-center gap-3"
    >
      <span
        style={{
          backgroundColor: `${cardHighlight}1F`,
          borderColor: `${cardHighlight}40`,
          color: textColor === '#000000' ? '#111827' : cardHighlight,
        }}
        className="p-3 rounded-2xl border"
      >
        {icon}
      </span>
      <div className="space-y-1 max-w-md">
        <h3 className="text-sm sm:text-base font-bold" style={{ color: textColor }}>
          {title}
        </h3>
        {description && (
          <p className="text-xs leading-relaxed" style={{ color: mutedTextColor }}>
            {description}
          </p>
        )}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
