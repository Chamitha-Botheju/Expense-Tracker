import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const TONE_STYLES = {
  neutral: 'bg-slate-100 text-slate-700',
  income: 'bg-emerald-50 text-emerald-700',
  expense: 'bg-rose-50 text-rose-700',
  positive: 'bg-sky-50 text-sky-700',
  negative: 'bg-amber-50 text-amber-700',
};

export default function SummaryCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = 'neutral',
  valueClassName,
  isLoading = false,
}) {
  return (
    <Card className="border-slate-200 bg-white shadow-xs">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {title}
            </p>
            {isLoading ? (
              <div className="h-7 w-32 animate-pulse rounded bg-slate-200" />
            ) : (
              <p
                className={cn(
                  'truncate text-2xl font-semibold tracking-tight text-slate-900',
                  valueClassName
                )}
              >
                {value}
              </p>
            )}
          </div>

          {Icon ? (
            <div
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                TONE_STYLES[tone] || TONE_STYLES.neutral
              )}
            >
              <Icon className="h-4 w-4" />
            </div>
          ) : null}
        </div>

        {subtitle ? (
          <p className="mt-2 text-xs text-slate-500">{subtitle}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
