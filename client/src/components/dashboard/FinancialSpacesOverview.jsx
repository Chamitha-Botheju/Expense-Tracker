import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency } from '@/lib/format';

export default function FinancialSpacesOverview({
  spaces = [],
  isLoading = false,
}) {
  return (
    <Card className="border-slate-200 bg-white shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base font-semibold text-slate-900">
            Financial Spaces
          </CardTitle>
          <p className="text-xs text-slate-500">
            Current ledger balances by space
          </p>
        </div>

        <Link
          to="/spaces"
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline"
        >
          <span>Manage</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : spaces.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No financial spaces found.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {spaces.map((space) => (
              <li
                key={space.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-900">
                      {space.name}
                    </span>
                    <Badge variant="outline" className="capitalize">
                      {space.space_type}
                    </Badge>
                    {space.status === 'archived' ? (
                      <Badge variant="secondary">Archived</Badge>
                    ) : null}
                  </div>
                </div>

                <span className="shrink-0 text-sm font-semibold text-slate-900">
                  {formatCurrency(space.balance, space.currency_code)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
