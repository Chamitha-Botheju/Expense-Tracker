import { useCallback, useEffect, useState } from 'react';
import { FolderOpen, Loader2, Pencil, Plus, RefreshCw, Tag, Trash2 } from 'lucide-react';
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

const CATEGORY_TYPES = [
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expense' },
];

export default function Categories() {
  const { refreshUser } = useAuth();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [selectedType, setSelectedType] = useState('income');
  const [formType, setFormType] = useState('income');
  const [formOpen, setFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deletingCategory, setDeletingCategory] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const loadCategories = useCallback(
    (signal) => {
      api
        .get('/categories', { signal })
        .then((data) => {
          if (signal?.aborted) return;
          setCategories(data?.categories || []);
          setLoadError('');
        })
        .catch((error) => {
          if (signal?.aborted || error?.name === 'AbortError') return;
          if (error?.status === 401) {
            refreshUser().catch(() => {});
            return;
          }
          setLoadError(error?.message || 'Failed to load categories.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [refreshUser]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadCategories(controller.signal);
    return () => controller.abort();
  }, [loadCategories, retryKey]);

  const visibleCategories = categories.filter(
    (category) => category.type === selectedType
  );
  const incomeCount = categories.filter(
    (category) => category.type === 'income'
  ).length;
  const expenseCount = categories.filter(
    (category) => category.type === 'expense'
  ).length;

  function openCreateDialog() {
    setEditingCategory(null);
    setName('');
    setFormType(selectedType);
    setFormError('');
    setSuccessMessage('');
    setFormOpen(true);
  }

  function openEditDialog(category) {
    setEditingCategory(category);
    setName(category.name);
    setFormError('');
    setSuccessMessage('');
    setFormOpen(true);
  }

  function handleFormOpenChange(open) {
    setFormOpen(open);
    if (!open) {
      setFormError('');
      setEditingCategory(null);
    }
  }

  async function refreshAfterMutation(message) {
    setSuccessMessage(message);
    setLoading(true);
    const controller = new AbortController();
    loadCategories(controller.signal);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    setSuccessMessage('');
    setSaving(true);

    const categoryType = editingCategory?.type || formType;
    try {
      if (editingCategory) {
        await api.put(`/categories/${editingCategory.id}`, {
          name: name.trim(),
        });
        setSuccessMessage(`${categoryType === 'income' ? 'Income' : 'Expense'} category updated.`);
      } else {
        await api.post('/categories', {
          name: name.trim(),
          type: categoryType,
        });
        setSuccessMessage(`${categoryType === 'income' ? 'Income' : 'Expense'} category created.`);
      }
      handleFormOpenChange(false);
      setLoading(true);
      const controller = new AbortController();
      loadCategories(controller.signal);
    } catch (error) {
      if (error?.status === 401) {
        refreshUser().catch(() => {});
        return;
      }
      if (error?.status === 409) {
        setFormError(
          'A category with this name already exists for this type. Choose a different name.'
        );
      } else {
        setFormError(error?.message || 'Failed to save category.');
      }
    } finally {
      setSaving(false);
    }
  }

  function openDeleteDialog(category) {
    setDeletingCategory(category);
    setDeleteError('');
    setSuccessMessage('');
  }

  function handleDeleteOpenChange(open) {
    if (!open && !deleting) {
      setDeletingCategory(null);
      setDeleteError('');
    }
  }

  async function handleDelete() {
    if (!deletingCategory) return;

    setDeleting(true);
    setDeleteError('');
    setSuccessMessage('');
    try {
      const categoryType = deletingCategory.type;
      await api.delete(`/categories/${deletingCategory.id}`);
      setDeletingCategory(null);
      await refreshAfterMutation(
        `${categoryType === 'income' ? 'Income' : 'Expense'} category deleted.`
      );
    } catch (error) {
      if (error?.status === 401) {
        refreshUser().catch(() => {});
        return;
      }
      if (error?.status === 409) {
        setDeleteError(
          'This category is used by an existing transaction or budget, so it cannot be deleted. Reassign or remove those records first.'
        );
      } else {
        setDeleteError(error?.message || 'Failed to delete category.');
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Categories
          </h2>
          <p className="text-sm text-slate-500">
            Keep income and expense transactions organized with your categories.
          </p>
        </div>
        <Button type="button" onClick={openCreateDialog}>
          <Plus className="h-4 w-4" />
          New Category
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

      <div
        role="tablist"
        aria-label="Category type"
        className="flex w-fit max-w-full gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-xs"
      >
        {[
          { value: 'income', label: 'Income Categories', count: incomeCount },
          { value: 'expense', label: 'Expense Categories', count: expenseCount },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selectedType === tab.value}
            onClick={() => setSelectedType(tab.value)}
            className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              selectedType === tab.value
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-xs ${
                selectedType === tab.value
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
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : loadError ? null : visibleCategories.length === 0 ? (
        <Card className="border-slate-200 bg-white shadow-xs">
          <CardContent className="p-10 text-center">
            <FolderOpen className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              No {selectedType} categories yet
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Add a {selectedType} category to organize matching transactions.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibleCategories.map((category) => (
            <Card
              key={category.id}
              className="border-slate-200 bg-white shadow-xs"
            >
              <CardHeader className="flex flex-row items-start justify-between gap-3 pb-0">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                    <Tag className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <CardTitle className="truncate text-base text-slate-900">
                      {category.name}
                    </CardTitle>
                    <Badge
                      variant="outline"
                      className={
                        category.type === 'income'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-rose-200 bg-rose-50 text-rose-700'
                      }
                    >
                      {category.type === 'income' ? 'Income' : 'Expense'}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex gap-2 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openEditDialog(category)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit name
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openDeleteDialog(category)}
                  className="text-rose-700 hover:text-rose-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={handleFormOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingCategory ? 'Edit Category' : 'Create Category'}
            </DialogTitle>
            <DialogDescription>
              {editingCategory
                ? `Rename this ${editingCategory.type} category. Its type stays the same.`
                : 'Add a category for income or expense transactions.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {formError}
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="category-name">Category name</Label>
              <Input
                id="category-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                required
                disabled={saving}
                autoFocus
              />
            </div>
            {!editingCategory ? (
              <div className="space-y-1.5">
                <Label htmlFor="category-type">Category type</Label>
                <Select
                  value={formType}
                  onValueChange={setFormType}
                  disabled={saving}
                >
                  <SelectTrigger id="category-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleFormOpenChange(false)}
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
                ) : editingCategory ? (
                  'Save Changes'
                ) : (
                  'Create Category'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deletingCategory)}
        onOpenChange={handleDeleteOpenChange}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete category?</DialogTitle>
            <DialogDescription>
              Delete “{deletingCategory?.name}”? Categories referenced by
              transactions or budgets cannot be deleted.
            </DialogDescription>
          </DialogHeader>
          {deleteError ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {deleteError}
            </div>
          ) : null}
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDeleteOpenChange(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                'Delete Category'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
