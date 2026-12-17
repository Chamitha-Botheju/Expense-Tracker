import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Landmark,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Star,
  Target,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { formatCurrency } from '@/lib/format';
import SpaceBudgetsDialog from '@/components/spaces/SpaceBudgetsDialog';

const SPACE_TYPES = [
  { value: 'project', label: 'Project' },
  { value: 'savings', label: 'Savings' },
  { value: 'business', label: 'Business' },
  { value: 'other', label: 'Other' },
];

const EMPTY_FORM = { name: '', space_type: 'project', description: '' };

function getSpaceTypeLabel(type) {
  return SPACE_TYPES.find((item) => item.value === type)?.label || type;
}

export default function Spaces() {
  const { refreshUser } = useAuth();
  const [spaces, setSpaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [statusTab, setStatusTab] = useState('active');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSpace, setEditingSpace] = useState(null);
  const [budgetsDialogOpen, setBudgetsDialogOpen] = useState(false);
  const [budgetSpace, setBudgetSpace] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [actionSpaceId, setActionSpaceId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const visibleSpaces = spaces.filter((space) => space.status === statusTab);
  const activeCount = spaces.filter((space) => space.status === 'active').length;
  const archivedCount = spaces.filter(
    (space) => space.status === 'archived'
  ).length;

  const loadSpaces = useCallback(
    (signal) => {
      api
        .get('/spaces', { signal })
        .then((data) => {
          if (signal?.aborted) return;
          setSpaces(data?.spaces || []);
          setLoadError('');
        })
        .catch((error) => {
          if (signal?.aborted || error?.name === 'AbortError') return;
          if (error?.status === 401) {
            refreshUser().catch(() => {});
            return;
          }
          setLoadError(error?.message || 'Failed to load financial spaces.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [refreshUser]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadSpaces(controller.signal);
    return () => controller.abort();
  }, [loadSpaces, retryKey]);

  function openCreateDialog() {
    setEditingSpace(null);
    setForm(EMPTY_FORM);
    setActionError('');
    setSuccessMessage('');
    setDialogOpen(true);
  }

  function openEditDialog(space) {
    setEditingSpace(space);
    setForm({
      name: space.name || '',
      space_type: space.space_type || 'other',
      description: space.description || '',
    });
    setActionError('');
    setSuccessMessage('');
    setDialogOpen(true);
  }

  function handleDialogOpenChange(open) {
    setDialogOpen(open);
    if (!open) {
      setActionError('');
      setEditingSpace(null);
    }
  }

  function openBudgetsDialog(space) {
    setBudgetSpace(space);
    setBudgetsDialogOpen(true);
  }

  function handleBudgetsDialogOpenChange(open) {
    setBudgetsDialogOpen(open);
    if (!open) {
      setBudgetSpace(null);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setActionError('');
    setSuccessMessage('');
    setSaving(true);

    const payload = {
      name: form.name.trim(),
      space_type: form.space_type,
      description: form.description.trim(),
    };

    try {
      if (editingSpace) {
        if (editingSpace.is_default) {
          await api.put(`/spaces/${editingSpace.id}`, {
            description: payload.description,
          });
        } else {
          await api.put(`/spaces/${editingSpace.id}`, payload);
        }
        setSuccessMessage('Financial space updated successfully.');
      } else {
        await api.post('/spaces', payload);
        setSuccessMessage('Financial space created successfully.');
      }
      handleDialogOpenChange(false);
      setLoading(true);
      const controller = new AbortController();
      loadSpaces(controller.signal);
    } catch (error) {
      if (error?.status === 401) {
        refreshUser().catch(() => {});
        return;
      }
      setActionError(error?.message || 'Failed to save financial space.');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusAction(space) {
    const restoring = space.status === 'archived';
    const actionLabel = restoring ? 'restore' : 'archive';
    const confirmation = restoring
      ? `Restore “${space.name}”? It will become active and available for new transactions.`
      : `Archive “${space.name}”? It will be unavailable for new transactions, while its history remains available.`;

    if (!window.confirm(confirmation)) return;

    setActionSpaceId(space.id);
    setActionError('');
    setSuccessMessage('');
    try {
      await api.patch(`/spaces/${space.id}/${actionLabel}`);
      setSuccessMessage(
        restoring ? 'Financial space restored.' : 'Financial space archived.'
      );
      setLoading(true);
      const controller = new AbortController();
      loadSpaces(controller.signal);
    } catch (error) {
      if (error?.status === 401) {
        refreshUser().catch(() => {});
        return;
      }
      setActionError(error?.message || `Failed to ${actionLabel} financial space.`);
    } finally {
      setActionSpaceId(null);
    }
  }

  async function handleDeleteSpace(space) {
    const confirmation =
      `Delete “${space.name}”? Any positive balance will be transferred to General Finances. A negative balance prevents deletion. Transaction and budget history will be preserved.`;

    if (!window.confirm(confirmation)) return;

    setActionSpaceId(space.id);
    setActionError('');
    setSuccessMessage('');
    try {
      await api.delete(`/spaces/${space.id}`);
      setSuccessMessage(
        'Financial space deleted. Any positive balance was transferred to General Finances, and its history was preserved.'
      );
      setLoading(true);
      setRetryKey((key) => key + 1);
    } catch (error) {
      if (error?.status === 401) {
        refreshUser().catch(() => {});
        return;
      }
      setActionError(error?.message || 'Failed to delete financial space.');
    } finally {
      setActionSpaceId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Financial Spaces
          </h2>
          <p className="text-sm text-slate-500">
            Organize your money into separate spaces and track each balance.
          </p>
        </div>
        <Button type="button" onClick={openCreateDialog}>
          <Plus className="h-4 w-4" />
          New Space
        </Button>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center"
        >
          <span>{loadError}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setLoading(true);
              setRetryKey((key) => key + 1);
            }}
            className="border-destructive/30 bg-white text-destructive hover:bg-destructive/5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      ) : null}

      {successMessage ? (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {successMessage}
        </div>
      ) : null}
      {actionError && !dialogOpen ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {actionError}
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Financial space status"
        className="flex w-fit max-w-full gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-xs"
      >
        {[
          { value: 'active', label: 'Active', count: activeCount },
          { value: 'archived', label: 'Archived', count: archivedCount },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={statusTab === tab.value}
            onClick={() => setStatusTab(tab.value)}
            className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              statusTab === tab.value
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.label}
            <span
              className={`rounded-full px-1.5 py-0.5 text-xs ${
                statusTab === tab.value
                  ? 'bg-white/15 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : loadError ? null : spaces.length === 0 ? (
        <Card className="border-slate-200 bg-white shadow-xs">
          <CardContent className="p-10 text-center">
            <Landmark className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              No financial spaces found
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Create a space to start organizing your finances.
            </p>
          </CardContent>
        </Card>
      ) : visibleSpaces.length === 0 ? (
        <Card className="border-slate-200 bg-white shadow-xs">
          <CardContent className="p-10 text-center">
            <Landmark className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              No {statusTab} spaces
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {statusTab === 'archived'
                ? 'Spaces you archive will appear here, where you can restore them.'
                : 'Create a custom financial space to organize another part of your finances.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleSpaces.map((space) => {
            const isArchived = space.status === 'archived';
            const isBusy = actionSpaceId === space.id;
            return (
              <Card
                key={space.id}
                className="border-slate-200 bg-white shadow-xs"
              >
                <CardHeader className="gap-3 pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base text-slate-900">
                        {space.name}
                      </CardTitle>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Badge variant="outline" className="capitalize">
                          {getSpaceTypeLabel(space.space_type)}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={
                            isArchived
                              ? 'border-slate-200 bg-slate-100 text-slate-600'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          }
                        >
                          {isArchived ? 'Archived' : 'Active'}
                        </Badge>
                        {space.is_default ? (
                          <Badge className="gap-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-50">
                            <Star className="h-3 w-3" />
                            Default
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                    <Landmark className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                  </div>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col gap-4">
                  <p className="min-h-10 text-sm text-slate-500">
                    {space.description || 'No description provided.'}
                  </p>
                  <div className="rounded-lg bg-slate-50 px-3.5 py-3">
                    <p className="text-xs font-medium text-slate-500">
                      Current balance
                    </p>
                    <p className="mt-1 text-xl font-semibold tracking-tight text-slate-900">
                      {formatCurrency(space.balance, space.currency_code)}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {space.currency_code}
                    </p>
                  </div>

                  <div className="mt-auto flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openBudgetsDialog(space)}
                    >
                      <Target className="h-3.5 w-3.5" />
                      View budgets
                    </Button>
                    {!isArchived ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditDialog(space)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                    ) : null}
                    {!space.is_default ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleStatusAction(space)}
                          disabled={isBusy}
                          className={
                            isArchived
                              ? ''
                              : 'text-rose-700 hover:text-rose-800'
                          }
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : isArchived ? (
                            <RotateCcw className="h-3.5 w-3.5" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                          {isArchived ? 'Restore' : 'Archive'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteSpace(space)}
                          disabled={isBusy}
                          className="text-rose-700 hover:text-rose-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      </>
                    ) : null}
                    {space.is_default && !isArchived ? (
                      <span className="self-center text-xs text-slate-500">
                        The default space cannot be renamed or archived.
                      </span>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingSpace ? 'Edit Financial Space' : 'Create Financial Space'}
            </DialogTitle>
            <DialogDescription>
              {editingSpace?.is_default
                ? 'Update the description for General Finances.'
                : editingSpace
                  ? 'Update the name, type, or description of this space.'
                  : 'Create a custom space for a project, savings goal, or business.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {actionError ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {actionError}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="space-name">Name</Label>
              <Input
                id="space-name"
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                maxLength={80}
                required
                disabled={Boolean(editingSpace?.is_default) || saving}
              />
            </div>

            {!editingSpace?.is_default ? (
              <div className="space-y-1.5">
                <Label htmlFor="space-type">Type</Label>
                <Select
                  value={form.space_type}
                  onValueChange={(value) =>
                    setForm((current) => ({ ...current, space_type: value }))
                  }
                  disabled={saving}
                >
                  <SelectTrigger id="space-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SPACE_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="space-description">Description</Label>
              <textarea
                id="space-description"
                value={form.description}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                maxLength={500}
                rows={3}
                disabled={saving}
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
              />
              <p className="text-right text-xs text-slate-500">
                {form.description.length}/500
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleDialogOpenChange(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : editingSpace ? (
                  'Save Changes'
                ) : (
                  'Create Space'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <SpaceBudgetsDialog
        open={budgetsDialogOpen}
        onOpenChange={handleBudgetsDialogOpenChange}
        space={budgetSpace}
      />
    </div>
  );
}
