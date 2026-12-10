import { useState } from 'react';
import { describeError } from '../../api/errorMessages';
import { useDeleteLink } from '../../hooks/useDeleteLink';
import { ErrorMessage } from '../shared/ErrorMessage';

interface Props {
  code: string;
  managementToken: string;
  onDeleted: () => void;
}

export function DeleteLink({ code, managementToken, onDeleted }: Props) {
  const [confirming, setConfirming] = useState(false);
  const mutation = useDeleteLink();

  async function confirmDelete() {
    try {
      await mutation.mutateAsync({ code, managementToken });
      onDeleted();
    } catch {
      // Shown below.
    }
  }

  return (
    <section aria-label="Delete link" className="rounded-xl border border-red-200 bg-white p-5">
      <h3 className="text-sm font-semibold text-red-700">Delete this link</h3>
      <p className="mt-1 text-sm text-slate-600">
        The short link stops working immediately. This cannot be undone.
      </p>
      {mutation.isError && (
        <div className="mt-3">
          <ErrorMessage title="Could not delete the link" message={describeError(mutation.error)} />
        </div>
      )}
      {confirming ? (
        <div role="alertdialog" aria-label="Confirm delete" className="mt-3 flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium">Delete {code} permanently?</span>
          <button
            type="button"
            onClick={confirmDelete}
            disabled={mutation.isPending}
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {mutation.isPending ? 'Deleting…' : 'Yes, delete'}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="mt-3 rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
        >
          Delete link
        </button>
      )}
    </section>
  );
}
