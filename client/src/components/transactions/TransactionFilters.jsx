import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function TransactionFilters({
  filters,
  spaces = [],
  categories = [],
  onFilterChange,
  onReset,
}) {
  const categoryDisabled =
    filters.type === 'transfer' || filters.type === 'opening_balance';

  const visibleCategories =
    filters.type === 'income' || filters.type === 'expense'
      ? categories.filter((c) => c.type === filters.type)
      : categories;

  const hasInvalidDateRange =
    Boolean(filters.start_date) &&
    Boolean(filters.end_date) &&
    filters.start_date > filters.end_date;

  return (
    <Card className="border-slate-200 bg-white shadow-xs">
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="filter-type" className="text-xs text-slate-600">
              Type
            </Label>
            <Select
              value={filters.type}
              onValueChange={(value) => onFilterChange('type', value)}
            >
              <SelectTrigger
                id="filter-type"
                className="w-full bg-white"
                aria-label="Filter by transaction type"
              >
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="income">Income</SelectItem>
                <SelectItem value="expense">Expense</SelectItem>
                <SelectItem value="transfer">Transfer</SelectItem>
                <SelectItem value="opening_balance">Opening Balance</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-space" className="text-xs text-slate-600">
              Financial Space
            </Label>
            <Select
              value={filters.space_id}
              onValueChange={(value) => onFilterChange('space_id', value)}
            >
              <SelectTrigger
                id="filter-space"
                className="w-full bg-white"
                aria-label="Filter by financial space"
              >
                <SelectValue placeholder="All Spaces" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Spaces</SelectItem>
                {spaces.map((space) => (
                  <SelectItem key={space.id} value={space.id}>
                    {space.name}
                    {space.status === 'archived' ? ' (Archived)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-category" className="text-xs text-slate-600">
              Category
            </Label>
            <Select
              value={categoryDisabled ? 'all' : filters.category_id}
              onValueChange={(value) => onFilterChange('category_id', value)}
              disabled={categoryDisabled}
            >
              <SelectTrigger
                id="filter-category"
                className="w-full bg-white"
                aria-label="Filter by category"
              >
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {visibleCategories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name} ({category.type})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-sort" className="text-xs text-slate-600">
              Sort By
            </Label>
            <div className="flex gap-2">
              <Select
                value={filters.sort_by}
                onValueChange={(value) => onFilterChange('sort_by', value)}
              >
                <SelectTrigger
                  id="filter-sort"
                  className="w-full bg-white"
                  aria-label="Sort field"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="transaction_date">
                    Transaction Date
                  </SelectItem>
                  <SelectItem value="created_at">Created Date</SelectItem>
                  <SelectItem value="amount">Amount</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={filters.sort_order}
                onValueChange={(value) => onFilterChange('sort_order', value)}
              >
                <SelectTrigger
                  className="w-28 shrink-0 bg-white"
                  aria-label="Sort direction"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="desc">Desc</SelectItem>
                  <SelectItem value="asc">Asc</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid flex-1 gap-3 sm:max-w-md sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="filter-start-date" className="text-xs text-slate-600">
                Start Date
              </Label>
              <Input
                id="filter-start-date"
                type="date"
                value={filters.start_date}
                onChange={(e) => onFilterChange('start_date', e.target.value)}
                className="bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="filter-end-date" className="text-xs text-slate-600">
                End Date
              </Label>
              <Input
                id="filter-end-date"
                type="date"
                value={filters.end_date}
                onChange={(e) => onFilterChange('end_date', e.target.value)}
                className="bg-white"
              />
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onReset}
            className="self-start sm:self-auto"
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset Filters
          </Button>
        </div>

        {hasInvalidDateRange ? (
          <p role="alert" className="text-xs text-destructive">
            Start date must be on or before end date.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
