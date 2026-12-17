import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import {
  TRANSACTION_TYPE_META,
  getTodayColomboDate,
  toDateInputValue,
} from '@/lib/transactionMeta';

const transactionFormSchema = z
  .object({
    type: z.enum(['income', 'expense', 'transfer', 'opening_balance']),
    from_space_id: z.string().optional(),
    to_space_id: z.string().optional(),
    category_id: z.string().optional(),
    amount: z
      .string()
      .trim()
      .min(1, 'Amount is required')
      .refine((val) => /^\d{1,10}(\.\d{1,2})?$/.test(val), {
        message:
          'Enter a valid positive amount (up to 10 digits and 2 decimals)',
      })
      .refine((val) => Number(val) > 0, {
        message: 'Amount must be greater than zero',
      }),
    description: z
      .string()
      .trim()
      .max(255, 'Description must be 255 characters or fewer')
      .optional(),
    transaction_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid YYYY-MM-DD date'),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'income') {
      if (!data.to_space_id) {
        ctx.addIssue({
          code: 'custom',
          path: ['to_space_id'],
          message: 'Destination space is required',
        });
      }
      if (!data.category_id) {
        ctx.addIssue({
          code: 'custom',
          path: ['category_id'],
          message: 'Income category is required',
        });
      }
    }

    if (data.type === 'expense') {
      if (!data.from_space_id) {
        ctx.addIssue({
          code: 'custom',
          path: ['from_space_id'],
          message: 'Source space is required',
        });
      }
      if (!data.category_id) {
        ctx.addIssue({
          code: 'custom',
          path: ['category_id'],
          message: 'Expense category is required',
        });
      }
    }

    if (data.type === 'transfer') {
      if (!data.from_space_id) {
        ctx.addIssue({
          code: 'custom',
          path: ['from_space_id'],
          message: 'Source space is required',
        });
      }
      if (!data.to_space_id) {
        ctx.addIssue({
          code: 'custom',
          path: ['to_space_id'],
          message: 'Destination space is required',
        });
      }
      if (
        data.from_space_id &&
        data.to_space_id &&
        data.from_space_id === data.to_space_id
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['to_space_id'],
          message: 'Source and destination spaces must be different',
        });
      }
    }

    if (data.type === 'opening_balance' && !data.to_space_id) {
      ctx.addIssue({
        code: 'custom',
        path: ['to_space_id'],
        message: 'Destination space is required',
      });
    }
  });

export default function TransactionFormDialog({
  open,
  onOpenChange,
  transaction = null,
  activeSpaces = [],
  categories = [],
  onSuccess,
}) {
  const { refreshUser } = useAuth();
  const isEditing = Boolean(transaction);
  const [serverError, setServerError] = useState('');
  const [serverErrorTransactionId, setServerErrorTransactionId] = useState(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const detailRequestIdRef = useRef(0);

  const defaultSpaceId =
    activeSpaces.find((s) => s.is_default)?.id || activeSpaces[0]?.id || '';

  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(transactionFormSchema),
    defaultValues: {
      type: 'expense',
      from_space_id: defaultSpaceId,
      to_space_id: '',
      category_id: '',
      amount: '',
      description: '',
      transaction_date: getTodayColomboDate(),
    },
  });

  const watchedType = watch('type');

  useEffect(() => {
    const requestId = ++detailRequestIdRef.current;

    if (!open || !transaction) {
      setIsLoadingDetail(false);
      if (open) {
        reset({
          type: 'expense',
          from_space_id: defaultSpaceId,
          to_space_id: '',
          category_id: '',
          amount: '',
          description: '',
          transaction_date: getTodayColomboDate(),
        });
      }
      return;
    }

    reset({
      type: transaction.type,
      from_space_id: transaction.from_space_id || '',
      to_space_id: transaction.to_space_id || '',
      category_id: transaction.category_id || '',
      amount: String(transaction.amount ?? ''),
      description: transaction.description ?? '',
      transaction_date: toDateInputValue(transaction.transaction_date),
    });

    const controller = new AbortController();
    setIsLoadingDetail(true);

    api
      .get(`/transactions/${transaction.id}`, { signal: controller.signal })
      .then((data) => {
        if (
          controller.signal.aborted ||
          detailRequestIdRef.current !== requestId ||
          !data?.transaction
        ) {
          return;
        }
        const tx = data.transaction;
        reset({
          type: tx.type,
          from_space_id: tx.from_space_id || '',
          to_space_id: tx.to_space_id || '',
          category_id: tx.category_id || '',
          amount: String(tx.amount ?? ''),
          description: tx.description ?? '',
          transaction_date: toDateInputValue(tx.transaction_date),
        });
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          err?.name === 'AbortError' ||
          detailRequestIdRef.current !== requestId
        ) {
          return;
        }
        if (err?.status === 401) {
          refreshUser().catch(() => {});
        }
      })
      .finally(() => {
        if (detailRequestIdRef.current === requestId) {
          setIsLoadingDetail(false);
        }
      });

    return () => {
      controller.abort();
      if (detailRequestIdRef.current === requestId) {
        detailRequestIdRef.current += 1;
        setIsLoadingDetail(false);
      }
    };
  }, [open, transaction, defaultSpaceId, reset, refreshUser]);

  function handleTypeChange(nextType) {
    setValue('type', nextType, { shouldValidate: false });
    setValue('category_id', '', { shouldValidate: false });
    if (nextType === 'income' || nextType === 'opening_balance') {
      setValue('from_space_id', '', { shouldValidate: false });
      setValue('to_space_id', defaultSpaceId, { shouldValidate: false });
    } else if (nextType === 'expense') {
      setValue('from_space_id', defaultSpaceId, { shouldValidate: false });
      setValue('to_space_id', '', { shouldValidate: false });
    } else if (nextType === 'transfer') {
      setValue('from_space_id', defaultSpaceId, { shouldValidate: false });
      const secondSpace =
        activeSpaces.find((s) => s.id !== defaultSpaceId)?.id || '';
      setValue('to_space_id', secondSpace, { shouldValidate: false });
    }
  }

  const showFromSpace =
    watchedType === 'expense' || watchedType === 'transfer';
  const showToSpace =
    watchedType === 'income' ||
    watchedType === 'transfer' ||
    watchedType === 'opening_balance';
  const showCategory = watchedType === 'income' || watchedType === 'expense';
  const showTransferSpaceMessage =
    watchedType === 'transfer' && activeSpaces.length < 2;
  const matchingCategories = categories.filter((c) => c.type === watchedType);

  function handleOpenChange(nextOpen) {
    setServerError('');
    onOpenChange(nextOpen);
  }

  async function onSubmit(values) {
    setServerError('');

    const payload = {
      amount: values.amount,
      description: values.description ?? '',
      transaction_date: values.transaction_date,
    };

    if (!isEditing) {
      payload.type = values.type;
    }

    if (values.type === 'income') {
      payload.to_space_id = values.to_space_id;
      payload.category_id = values.category_id;
    } else if (values.type === 'expense') {
      payload.from_space_id = values.from_space_id;
      payload.category_id = values.category_id;
    } else if (values.type === 'transfer') {
      payload.from_space_id = values.from_space_id;
      payload.to_space_id = values.to_space_id;
    } else if (values.type === 'opening_balance') {
      payload.to_space_id = values.to_space_id;
    }

    try {
      if (isEditing) {
        await api.put(`/transactions/${transaction.id}`, payload);
      } else {
        await api.post('/transactions', payload);
      }
      onOpenChange(false);
      onSuccess?.();
    } catch (error) {
      if (error?.status === 401) {
        refreshUser().catch(() => {});
        return;
      }
      setServerError(
        error?.message || 'Failed to save transaction. Please try again.'
      );
      setServerErrorTransactionId(transaction?.id ?? null);
    }
  }

  const typeMeta = TRANSACTION_TYPE_META[watchedType];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? 'Edit Transaction' : 'New Transaction'}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Update the transaction details below. Transaction type is locked.'
              : 'Record income, an expense, a space transfer, or an opening balance.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {serverError &&
          serverErrorTransactionId === (transaction?.id ?? null) ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {serverError}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="tx-type">Transaction Type</Label>
            {isEditing ? (
              <div className="flex items-center gap-2 pt-1">
                <Badge variant="outline" className={typeMeta?.badgeClass}>
                  {typeMeta?.label || watchedType}
                </Badge>
                <span className="text-xs text-slate-500">
                  Delete and recreate to change type
                </span>
              </div>
            ) : (
              <Controller
                name="type"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={handleTypeChange}>
                    <SelectTrigger id="tx-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="expense">Expense</SelectItem>
                      <SelectItem value="income">Income</SelectItem>
                      <SelectItem value="transfer">Transfer</SelectItem>
                      <SelectItem value="opening_balance">
                        Opening Balance
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </div>

          {showFromSpace ? (
            <div className="space-y-1.5">
              <Label htmlFor="tx-from-space">Source Space</Label>
              <Controller
                name="from_space_id"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="tx-from-space" className="w-full">
                      <SelectValue placeholder="Select source space" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeSpaces.map((space) => (
                        <SelectItem key={space.id} value={space.id}>
                          {space.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.from_space_id ? (
                <p className="text-xs text-destructive">
                  {errors.from_space_id.message}
                </p>
              ) : null}
            </div>
          ) : null}

          {showToSpace ? (
            <div className="space-y-1.5">
              <Label htmlFor="tx-to-space">Destination Space</Label>
              <Controller
                name="to_space_id"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="tx-to-space" className="w-full">
                      <SelectValue placeholder="Select destination space" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeSpaces.map((space) => (
                        <SelectItem key={space.id} value={space.id}>
                          {space.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.to_space_id ? (
                <p className="text-xs text-destructive">
                  {errors.to_space_id.message}
                </p>
              ) : null}
            </div>
          ) : null}

          {showTransferSpaceMessage ? (
            <p className="text-xs text-amber-700">
              You need at least two active financial spaces to make a transfer.
            </p>
          ) : null}

          {showCategory ? (
            <div className="space-y-1.5">
              <Label htmlFor="tx-category">
                {watchedType === 'income'
                  ? 'Income Category'
                  : 'Expense Category'}
              </Label>
              <Controller
                name="category_id"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="tx-category" className="w-full">
                      <SelectValue placeholder="Select a category" />
                    </SelectTrigger>
                    <SelectContent>
                      {matchingCategories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {matchingCategories.length === 0 ? (
                <p className="text-xs text-amber-700">
                  No {watchedType} categories found. Create one in Categories
                  first.
                </p>
              ) : null}
              {errors.category_id ? (
                <p className="text-xs text-destructive">
                  {errors.category_id.message}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tx-amount">Amount</Label>
              <Input
                id="tx-amount"
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                {...register('amount')}
              />
              {errors.amount ? (
                <p className="text-xs text-destructive">
                  {errors.amount.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tx-date">Date</Label>
              <Input
                id="tx-date"
                type="date"
                {...register('transaction_date')}
              />
              {errors.transaction_date ? (
                <p className="text-xs text-destructive">
                  {errors.transaction_date.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-description">Description</Label>
            <Input
              id="tx-description"
              type="text"
              maxLength={255}
              placeholder="Optional note (e.g. Monthly salary, Groceries)"
              {...register('description')}
            />
            {errors.description ? (
              <p className="text-xs text-destructive">
                {errors.description.message}
              </p>
            ) : null}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || isLoadingDetail}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : isEditing ? (
                'Save Changes'
              ) : (
                'Create Transaction'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
